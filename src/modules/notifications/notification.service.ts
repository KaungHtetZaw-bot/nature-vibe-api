import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and } from '@prisma/orm-postgres/orm-client';
import { db } from '../../prisma/db.js';
import type { AuthenticatedUser } from '../../auth/strategies/jwt/jwt.strategy.js';
import { QueryNotificationDto } from './dto/query-notification.dto.js';
import { RegisterDeviceDto } from './dto/register-device.dto.js';
import { SendPushDto } from './dto/send-push.dto.js';
import {
  categoryForNotificationType,
  type NotificationTypeValue,
} from './notification.constants.js';
import { ExpoPushProvider } from './providers/expo-push.provider.js';

/** JSON payload stored in `Notification.data` — enough for the client to deep-link. */
export type NotificationData = Record<string, string | number | boolean | null>;

export interface CreateNotificationInput {
  userId: number;
  type: NotificationTypeValue;
  title: string;
  body: string;
  data?: NotificationData;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(private readonly expoPushProvider: ExpoPushProvider) {}

  async registerDevice(userId: number, dto: RegisterDeviceDto) {
    // Upsert on the token's unique constraint — `conflictOn` defaults to the
    // primary key, which the create branch does not supply.
    return db.orm.public.DeviceToken.upsert({
      create: {
        userId,
        token: dto.token,
        platform: dto.platform,
        isActive: true,
      },
      update: {
        userId,
        platform: dto.platform,
        isActive: true,
      },
      conflictOn: { token: dto.token },
    });
  }

  async create(input: CreateNotificationInput) {
    const notification = await db.orm.public.Notification.create({
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      data: input.data ?? null,
    });

    // Push is best-effort and must never delay or fail the caller, so it
    // runs detached (all failures are caught inside `pushToDevices`).
    void this.pushToDevices(input, notification.id);

    return notification;
  }

  /**
   * Fans the notification out to every active device of the recipient.
   * Tokens Expo rejects as dead are deactivated so they stop costing sends.
   */
  private async pushToDevices(
    input: CreateNotificationInput,
    notificationId: number,
  ): Promise<void> {
    try {
      const devices = await db.orm.public.DeviceToken.where((device) =>
        and(device.userId.eq(input.userId), device.isActive.eq(true)),
      ).all();
      if (devices.length === 0) {
        return;
      }

      const data = this.buildPushData(input, notificationId);
      const category = categoryForNotificationType(input.type);
      const accepted: Array<{ token: string; ticketId: string }> = [];

      await Promise.all(
        devices.map(async (device) => {
          const result = await this.expoPushProvider.sendToDevice(
            device.token,
            {
              title: input.title,
              body: input.body,
              data,
            },
            category,
          );

          if (result.status === 'invalid-token') {
            await this.deactivateToken(device.token, input.userId);
          } else if (result.status === 'failed') {
            this.logger.warn(
              `Push to user ${input.userId} failed: ${result.error}`,
            );
          } else {
            accepted.push({ token: device.token, ticketId: result.id });
          }
        }),
      );

      // A ticket only means "Expo accepted the message". Receipts report
      // what FCM/APNs actually did and are the only way to catch a token
      // that died after the send (uninstall, revoked permission).
      await this.reconcileReceipts(accepted, input.userId);
    } catch (error) {
      this.logger.warn(
        `Push fan-out failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /** Deactivate a token Expo reported as permanently dead. */
  private async deactivateToken(token: string, userId: number): Promise<void> {
    await db.orm.public.DeviceToken.where({ token }).update({
      isActive: false,
    });
    this.logger.warn(`Deactivated stale device token for user ${userId}`);
  }

  /**
   * Poll receipts for accepted tickets and deactivate the devices whose
   * tokens came back `DeviceNotRegistered`. Best-effort: receipt problems
   * must never fail the notification fan-out.
   */
  private async reconcileReceipts(
    accepted: ReadonlyArray<{ token: string; ticketId: string }>,
    userId: number,
  ): Promise<void> {
    if (accepted.length === 0) return;

    const failures = await this.expoPushProvider.checkReceipts(
      accepted.map((entry) => entry.ticketId),
    );
    const deadTickets = new Set(
      failures.filter((failure) => failure.dead).map((f) => f.ticketId),
    );
    if (deadTickets.size === 0) return;

    await Promise.all(
      accepted.map(async ({ token, ticketId }) => {
        if (deadTickets.has(ticketId)) {
          await this.deactivateToken(token, userId);
        }
      }),
    );
  }

  /** Push data payload; `type` + row id let the client route taps. */
  private buildPushData(
    input: CreateNotificationInput,
    notificationId: number,
  ): Record<string, string> {
    const data: Record<string, string> = {
      type: input.type,
      notificationId: String(notificationId),
    };
    for (const [key, value] of Object.entries(input.data ?? {})) {
      if (value !== null) {
        data[key] = String(value);
      }
    }
    return data;
  }

  /** Paginated inbox of the caller's own notifications, newest first. */
  async findAll(query: QueryNotificationDto, user: AuthenticatedUser) {
    const { page, limit, isRead } = query;

    let notifications = db.orm.public.Notification.where(
      (notification) => notification.userId.eq(user.userId),
    );
    if (isRead !== undefined) {
      notifications = notifications.where(
        (notification) => notification.isRead.eq(isRead),
      );
    }

    const [items, totals] = await Promise.all([
      notifications
        .orderBy([
          (notification) => notification.createdAt.desc(),
          (notification) => notification.id.desc(),
        ])
        .limit(limit)
        .offset((page - 1) * limit)
        .all(),
      notifications.aggregate((aggregate) => ({ total: aggregate.count() })),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total: totals.total,
        totalPages: Math.ceil(totals.total / limit),
      },
    };
  }

  async unreadCount(user: AuthenticatedUser) {
    const totals = await db.orm.public.Notification.where((notification) =>
      and(
        notification.userId.eq(user.userId),
        notification.isRead.eq(false),
      ),
    ).aggregate((aggregate) => ({ count: aggregate.count() }));

    return { count: totals.count };
  }

  /** Marks one own notification as read; `readAt` is kept if it was already read. */
  async markRead(id: number, user: AuthenticatedUser) {
    const notification = await db.orm.public.Notification.where({
      id,
      userId: user.userId,
    }).first();
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }
    if (notification.isRead) {
      return notification;
    }

    const updated = await db.orm.public.Notification.where({
      id,
      userId: user.userId,
    }).update({ isRead: true, readAt: new Date() });

    return updated ?? notification;
  }

  async markAllRead(user: AuthenticatedUser) {
    const updated = await db.orm.public.Notification.where(
      (notification) =>
        and(
          notification.userId.eq(user.userId),
          notification.isRead.eq(false),
        ),
    ).updateAndCount({ isRead: true, readAt: new Date() });

    return { updated };
  }

  async remove(id: number, user: AuthenticatedUser) {
    const notification = await db.orm.public.Notification.where({
      id,
      userId: user.userId,
    }).first();
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    await db.orm.public.Notification.where({
      id,
      userId: user.userId,
    }).delete();

    return notification;
  }

  async unregisterDevice(userId: number, token: string) {
    return await db.orm.public.DeviceToken
      .where({
        userId,
        token,
      })
      .update({
        isActive: false,
      });
  }

  /**
   * Generic push: raises a GENERAL in-app notification for the recipient and
   * fans out to their devices through the same detached path as booking events.
   */
  async sendPush(dto: SendPushDto) {
    const user = await db.orm.public.User.whereUnique({ id: dto.userId })
      .first();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.create({
      userId: dto.userId,
      type: 'GENERAL',
      title: dto.title,
      body: dto.body,
      data: dto.data,
    });
  }

  async testPushNotification(userId: number, token: string) {
    // Only allow testing against a device the caller registered, so the
    // endpoint can't be used to push-spam arbitrary tokens.
    const device = await db.orm.public.DeviceToken.where({
      userId,
      token,
    }).first();
    if (!device) {
      throw new NotFoundException('Device not found');
    }

    return this.expoPushProvider.sendToDevice(token, {
      title: 'Nature Vibe Test Notification',
      body: 'Your notification system is working!',
      data: {
        screen: 'Notifications',
      },
    });
  }
}