import { Injectable, Logger } from '@nestjs/common';
import { Expo, type ExpoPushMessage, type ExpoPushTicket } from 'expo-server-sdk';

/** Outcome of one push attempt — drives token hygiene in the fan-out. */
export type ExpoPushResult =
  /** Delivered to Expo (ticket accepted). */
  | { status: 'sent'; id: string }
  /** The token can never work again — the caller should deactivate it. */
  | { status: 'invalid-token' }
  /** Transient or unexpected failure — keep the device and retry later. */
  | { status: 'failed'; error: string };

@Injectable()
export class ExpoPushProvider {
  private readonly logger = new Logger(ExpoPushProvider.name);

  // Optional: an access token raises Expo's push rate limits. Without one
  // pushes still work at the lower anonymous limit.
  private readonly expo = new Expo({
    accessToken: process.env.EXPO_ACCESS_TOKEN || undefined,
  });

  async sendToDevice(
    token: string,
    payload: Omit<ExpoPushMessage, 'to'>,
  ): Promise<ExpoPushResult> {
    // Not an Expo push token (e.g. a raw FCM token from a bare build):
    // Expo can never deliver to it, so treat it as dead rather than
    // spending a request on a guaranteed rejection.
    const preview = `${token.slice(0, 24)}…`;
    if (!Expo.isExpoPushToken(token)) {
      this.logger.warn(`Not an Expo push token: ${preview}`);
      return { status: 'invalid-token' };
    }

    const message: ExpoPushMessage = {
      to: token,
      sound: 'default',
      channelId: 'nature-vibe-default-v2',
      priority: "high",
      ...payload,
    };

    try {
      const tickets = await this.expo.sendPushNotificationsAsync([message]);
      const ticket: ExpoPushTicket | undefined = tickets[0];

      if (!ticket) {
        return { status: 'failed', error: 'Expo returned no ticket' };
      }

      if (ticket.status === 'error') {
        // DeviceNotRegistered: the token is no longer linked to a device
        // (app uninstalled, Expo Go session expired) — dead for good.
        if (ticket.details?.error === 'DeviceNotRegistered') {
          this.logger.warn(
            `Expo reports DeviceNotRegistered for ${token.slice(0, 24)}…`,
          );
          return { status: 'invalid-token' };
        }
        // Everything else (rate limit, provider hiccup, payload too big…)
        // is potentially transient — keep the token and retry next time.
        this.logger.error(`Expo push failed: ${ticket.message}`);
        return { status: 'failed', error: ticket.message };
      }

      return { status: 'sent', id: ticket.id };
    } catch (error) {
      this.logger.error(
        'Failed to send Expo push notification',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
