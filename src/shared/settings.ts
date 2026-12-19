import type { Saved } from './logic';

// Single source of truth for every feature toggle. The popup is generated from FEATURES,
// so adding a feature means: add an entry here, then a hook with the same key in src/inject/features.ts.

export interface FeatureInfo {
  key: FeatureKey;
  label: string;
  hint: string;
  /** Changes a limit WhatsApp enforces against spam: off by default, warned about in the popup. */
  risky?: boolean;
}

export const DEFAULTS = {
  keepDeleted: true,
  keepEdited: true,
  senderDevice: true,
  exactTime: true,
  saveStatus: true,
  onlineAlerts: false,
  mentionAll: true,
  hiddenReadTicks: true,
  noReadReceipts: false,
  noStatusSeen: false,
  hideTyping: false,
  hideOnline: false,
  unlimitedForward: false,
  revokeAnytime: false,
};

export type FeatureKey = keyof typeof DEFAULTS;
export type Settings = Record<FeatureKey, boolean>;

export const FEATURES: FeatureInfo[] = [
  { key: 'keepDeleted', label: 'Keep deleted messages', hint: 'Messages and statuses deleted for everyone stay, with a note. Includes admin deletes and your own from other devices. Saved for good: see Saved messages.' },
  { key: 'keepEdited', label: 'Keep edited messages', hint: 'Every earlier text shows on the message, saved for good.' },
  { key: 'senderDevice', label: 'Show sender device', hint: 'An iPhone, Android or computer icon beside each message.' },
  { key: 'exactTime', label: 'Exact time', hint: 'Date and time to the second on each message. Hover your own message for when it was delivered and read.' },
  { key: 'saveStatus', label: 'Save statuses', hint: 'A Save button on photos and videos in the status viewer.' },
  { key: 'onlineAlerts', label: 'Online alerts', hint: 'Tap the bell in a chat to get a notification when that person comes online, and a green dot in the chat list. May not work while your own online status or last seen is hidden.' },
  { key: 'mentionAll', label: '@admins', hint: 'Type @admins in a group to mention every admin. For everyone, use WhatsApp\'s own @all.' },
  { key: 'hiddenReadTicks', label: 'Blue ticks with receipts off', hint: 'See when people read your messages after you turn off read receipts on your phone.' },
  { key: 'noReadReceipts', label: 'Read without blue ticks', hint: 'Open chats without telling the sender you read them.' },
  { key: 'noStatusSeen', label: 'View statuses unseen', hint: 'Watch statuses without appearing in the viewer list.' },
  { key: 'hideTyping', label: 'Hide typing', hint: 'Others don\'t see "typing…" or "recording audio…" from you.' },
  { key: 'hideOnline', label: 'Hide online', hint: 'Others don\'t see you online while WhatsApp Web is open.' },
  { key: 'unlimitedForward', label: 'Forward to any number of chats', hint: 'Lifts the limit of 5 chats per forward.', risky: true },
  { key: 'revokeAnytime', label: 'Delete for everyone anytime', hint: 'Lifts the 60-hour limit on deleting your messages for everyone.', risky: true },
];

/** Storage may hold a partial or stale object: keep only known keys, fall back to defaults. */
export function mergeSettings(stored: unknown): Settings {
  const out = { ...DEFAULTS };
  if (stored && typeof stored === 'object') {
    for (const k of Object.keys(DEFAULTS) as FeatureKey[]) {
      const v = (stored as Record<string, unknown>)[k];
      if (typeof v === 'boolean') out[k] = v;
    }
  }
  return out;
}

/** Feature state the page script reports, shown as a dot in the popup. */
export type Health = 'loading' | 'on' | 'off' | 'missing' | 'error';
export type HealthReport = Partial<Record<FeatureKey, Health>>;

// Messages over the private MessagePort between content script and page script.
export type ToPage =
  | { type: 'settings'; settings: Settings }
  | { type: 'saved'; entries: Saved[]; removed?: string[]; all?: boolean }
  | { type: 'watch'; ids: string[] };
export type FromPage = { type: 'health'; health: HealthReport } | { type: 'save'; entry: Saved } | { type: 'watch'; ids: string[] };

/** Window message types of the one-time handshake that hands over the port. */
export const HANDSHAKE = 'wwe-port';
export const RETRY = 'wwe-port?';
