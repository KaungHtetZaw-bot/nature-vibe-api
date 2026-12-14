import { Injectable, Logger } from '@nestjs/common';
import {
  Expo,
  type ExpoPushMessage,
  type ExpoPushReceipt,
  type ExpoPushTicket,
} from 'expo-server-sdk';

import {
  NOTIFICATION_CHANNELS,
  type NotificationCategory,
} from '../notification.constants.js';

/** Outcome of one push attempt — drives token hygiene in the fan-out. */
export type ExpoPushResult =
  /** Delivered to Expo (ticket accepted). */
  | { status: 'sent'; id: string }
  /** The token can never work again — the caller should deactivate it. */
  | { status: 'invalid-token' }
  /** Transient or unexpected failure — keep the device and retry later. */
  | { status: 'failed'; error: string };

/** One delivery failure read back from an Expo receipt. */
export interface ExpoReceiptFailure {
  /** Receipt (ticket) id the failure belongs to — maps back to a device. */
  ticketId: string;
  /** Expo/FCM/APNs error code when present, otherwise the raw message. */
  error: string;
  /**
   * `true` only for `DeviceNotRegistered`: the token is permanently dead
   * and the caller should deactivate the device row.
   */
  dead: boolean;
}

/**
 * Ticket-level errors that are worth exactly one delayed resend. The SDK
 * already retries HTTP 429/network blips; these codes come back as a
 * completed response where a short pause genuinely helps (rate limit,
 * FCM/APNs hiccup).
 */
const TRANSIENT_TICKET_ERRORS = new Set([
  'MessageRateExceeded',
  'ProviderError',
]);

/** Attempts per device (1 initial + 1 retry on transient failures). */
const MAX_SEND_ATTEMPTS = 2;
const TICKET_RETRY_DELAY_MS = 1_500;

/**
 * Receipt polling schedule (ms between polls).
 *
 * A ticket only proves "Expo accepted the message" — the receipt is what
 * FCM/APNs eventually reports back (usually within seconds; Expo keeps
 * receipts for ~24h). Two polls cover the common case, then we stop: a
 * missed detection only costs one wasted send later, because the next
 * ticket for a dead token fails with `DeviceNotRegistered` anyway.
 */
const RECEIPT_POLL_DELAYS_MS = [3_000, 20_000];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class ExpoPushProvider {
  private readonly logger = new Logger(ExpoPushProvider.name);

  // Optional: an access token raises Expo's push rate limits. Without one
  // pushes still work at the lower anonymous limit.
  private readonly expo = new Expo({
    accessToken: process.env.EXPO_ACCESS_TOKEN || undefined,
  });

  /**
   * Send one message to one device.
   *
   * `category` selects the Android channel the payload is tagged with —
   * see `notification.constants.ts` (must match the IDs the app registers
   * at startup).
   */
  async sendToDevice(
    token: string,
    payload: Omit<ExpoPushMessage, 'to'>,
    category: NotificationCategory = 'GENERAL',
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
      sound: 'default',
      priority: 'high',
      ...payload,
      to: token,
      // Explicit channel: without one Expo routes Android notifications
      // to its own user-facing "Default" channel, ignoring ours.
      channelId: NOTIFICATION_CHANNELS[category],
    };

    let lastError = 'Expo returned no ticket';

    for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt++) {
      if (attempt > 1) await delay(TICKET_RETRY_DELAY_MS);

      let ticket: ExpoPushTicket | undefined;
      try {
        const tickets = await this.expo.sendPushNotificationsAsync([message]);
        ticket = tickets[0];
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        this.logger.error(
          'Failed to send Expo push notification',
          error instanceof Error ? error.stack : String(error),
        );
        continue;
      }

      if (!ticket) {
        lastError = 'Expo returned no ticket';
        continue;
      }

      if (ticket.status === 'ok') {
        return { status: 'sent', id: ticket.id };
      }

      // DeviceNotRegistered: the token is no longer linked to a device
      // (app uninstalled, Expo Go session expired) — dead for good.
      if (ticket.details?.error === 'DeviceNotRegistered') {
        this.logger.warn(`Expo reports DeviceNotRegistered for ${preview}`);
        return { status: 'invalid-token' };
      }

      lastError = ticket.message;
      const code = ticket.details?.error;
      if (code && !TRANSIENT_TICKET_ERRORS.has(code)) {
        // Deterministic failure (bad payload, credentials…) — a retry
        // would produce the same answer.
        break;
      }
    }

    return { status: 'failed', error: lastError };
  }

  /**
   * Poll Expo for the delivery receipts of previously accepted tickets and
   * return the failures.
   *
   * This is the only way to learn that a token died *after* the ticket was
   * issued (uninstall, revoked permission, expired APNs token) — the send
   * call itself reports success in that case.
   */
  async checkReceipts(ticketIds: readonly string[]): Promise<ExpoReceiptFailure[]> {
    let pending = [...new Set(ticketIds)].filter((id) => id.length > 0);
    const failures: ExpoReceiptFailure[] = [];

    for (const waitMs of RECEIPT_POLL_DELAYS_MS) {
      if (pending.length === 0) break;
      await delay(waitMs);

      const notReady: string[] = [];
      try {
        for (const chunk of this.expo.chunkPushNotificationReceiptIds(pending)) {
          const receipts = await this.expo.getPushNotificationReceiptsAsync(
            chunk,
          );
          for (const id of chunk) {
            const receipt: ExpoPushReceipt | undefined = receipts[id];
            if (!receipt) {
              // Not delivered to FCM/APNs yet — ask again next poll.
              notReady.push(id);
              continue;
            }
            if (receipt.status === 'error') {
              const code = receipt.details?.error;
              failures.push({
                ticketId: id,
                error: code ?? receipt.message,
                dead: code === 'DeviceNotRegistered',
              });
            }
          }
        }
      } catch (error) {
        // Receipt lookup is best-effort: give up for this batch rather
        // than failing the (already sent) notification fan-out.
        this.logger.warn(
          `Push receipt check failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        break;
      }

      pending = notReady;
    }

    if (failures.length > 0) {
      this.logger.warn(
        `Push receipts reported ${failures.length} failure(s): ${failures
          .map((f) => `${f.ticketId}→${f.error}`)
          .join(', ')}`,
      );
    }

    return failures;
  }
}
