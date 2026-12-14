/**
 * Notification delivery contract shared with the mobile app.
 *
 * The channel IDs below MUST stay in sync with
 * `nature-vibe-app/src/features/notifications/constants/notificationChannels.ts`:
 * Android routes a push purely by the `channelId` embedded in the payload
 * (the app creates these channels at startup).
 *
 * Naming: `nature-vibe-<category>-v1`. The `-v1` suffix lets a future
 * config change ship as a new channel — Android never updates an existing
 * channel's settings.
 *
 * iOS has no channels. It only has categories, and those exist to attach
 * action buttons; no notification uses actions today, so no iOS category
 * is declared here. It belongs in this file on the day actions ship.
 */

/** Android channel IDs grouped by category. */
export const NOTIFICATION_CHANNELS = {
  BOOKING: 'nature-vibe-booking-v1',
  REMINDER: 'nature-vibe-reminder-v1',
  GENERAL: 'nature-vibe-general-v1',
} as const;

export type NotificationCategory = keyof typeof NOTIFICATION_CHANNELS;

/** Every stored notification type (contract valueSet `NotificationType`). */
export type NotificationTypeValue =
  | 'BOOKING_CREATED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_REJECTED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_COMPLETED'
  | 'BOOKING_REMINDER'
  | 'GENERAL';

/**
 * Map a stored notification type onto its delivery category:
 * booking lifecycle → BOOKING, scheduled reminders → REMINDER,
 * everything else (admin/test pushes) → GENERAL.
 */
export function categoryForNotificationType(
  type: NotificationTypeValue,
): NotificationCategory {
  switch (type) {
    case 'BOOKING_REMINDER':
      return 'REMINDER';
    case 'GENERAL':
      return 'GENERAL';
    default:
      return 'BOOKING';
  }
}
