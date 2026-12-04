export interface FcmMessage {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export type FcmSendResult =
  | { status: 'sent'; messageId: string }
  /** The token is permanently unusable — the caller should deactivate the device. */
  | { status: 'invalid-token' }
  /** Transient or unexpected failure — keep the device and try again later. */
  | { status: 'failed'; error: string }
  /** Firebase credentials are not configured; push is disabled. */
  | { status: 'unconfigured' };
