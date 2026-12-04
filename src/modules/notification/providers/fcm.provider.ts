import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import type {
  FcmMessage,
  FcmSendResult,
} from './types/fcm-message.type.js';

/**
 * FCM error codes that mean the registration token itself is dead — the
 * device should be dropped from `DeviceToken` instead of retried.
 */
const INVALID_TOKEN_CODES = new Set([
  'messaging/invalid-argument',
  'messaging/invalid-registration-token',
  'messaging/registration-token-not-registered',
  'messaging/installation-id-not-registered',
]);

@Injectable()
export class FcmProvider {
  private readonly messaging: Messaging | null;
  private readonly logger = new Logger(FcmProvider.name);

  constructor(private readonly configService: ConfigService) {
    const projectId = this.configService.get<string>('FIREBASE_PROJECT_ID');
    const clientEmail = this.configService.get<string>('FIREBASE_CLIENT_EMAIL');
    const privateKey = this.configService
      .get<string>('FIREBASE_PRIVATE_KEY')
      ?.replace(/\\n/g, '\n');

    if (!projectId || !clientEmail || !privateKey) {
      // Push is best-effort: run without it rather than refusing to boot.
      this.logger.error(
        'Firebase credentials missing (FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) — FCM push is disabled',
      );
      this.messaging = null;
      return;
    }

    const app =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            credential: cert({ projectId, clientEmail, privateKey }),
          });

    this.messaging = getMessaging(app);
  }

  /** Best-effort send: never throws; reports whether the token is dead. */
  async sendToDevice(message: FcmMessage): Promise<FcmSendResult> {
    if (!this.messaging) {
      return { status: 'unconfigured' };
    }

    try {
      const messageId = await this.messaging.send({
        token: message.token,
        notification: {
          title: message.title,
          body: message.body,
        },
        data: message.data,
        android: {
          priority: 'high',
          notification: {
            channelId: 'default',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
            },
          },
        },
      });

      this.logger.log(`FCM message sent: ${messageId}`);

      return { status: 'sent', messageId };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code && INVALID_TOKEN_CODES.has(code)) {
        this.logger.warn(`FCM rejected device token (${code})`);
        return { status: 'invalid-token' };
      }

      this.logger.error(
        'Failed to send FCM notification',
        error instanceof Error ? error.stack : String(error),
      );

      return {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
