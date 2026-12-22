import { DEVICES, type Device, type QuickReply } from './logic';
import type { Saved } from './saved';

// Single source of truth for every feature toggle. The popup is generated from FEATURES,
// so adding a feature means: add an entry here, then a hook with the same key in src/inject/features/.

export interface FeatureInfo {
  key: FeatureKey;
  label: string;
  hint: string;
  group: GroupKey;
  /** A shorter name for the popup's quick switches, when the label is long. */
  short?: string;
  /** Changes a limit WhatsApp enforces against spam: off by default, warned about in the popup. */
  risky?: boolean;
}

/** Settings page sections, in order. `risky` holds the features that lift anti-spam limits. */
export const GROUPS = [
  { key: 'messages', label: 'Messages', intro: 'Keep what others delete, edit or send once, and see more about each message.' },
  { key: 'chats', label: 'Chats', intro: 'Tools for the chat list and the open chat.' },
  { key: 'privacy', label: 'Privacy', intro: 'Control what others see of you, and what people around you see on your screen.' },
  { key: 'risky', label: 'Use with care', intro: 'These lift limits WhatsApp uses against spam. Using them a lot can get your account flagged or banned.' },
] as const;
export type GroupKey = (typeof GROUPS)[number]['key'];

/** WhatsApp's own chat themes, by the IDs it uses (WAWebChatThemeEnums). */
export const THEMES = ['Default', 'WhatsApp-Green', 'Pearl-Indigo', 'Tyrian-Purple', 'Sunset-Orange', 'Merino-Teal', 'Royal-Blue', 'Dark-Cerulean', 'Charcoal-Green', 'Persian-Plum', 'Dune-Mono', 'Default-Blue', 'Default-Mono', 'Sky-Blue', 'Brown', 'Cream', 'Emerald', 'Lemon', 'Lime', 'Pink', 'Red', 'Sunrise-Orange', 'Warm-Yellow'] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULTS = {
  keepDeleted: true,
  keepEdited: true,
  keepViewOnce: false,
  senderDevice: true,
  exactTime: true,
  saveStatus: true,
  onlineAlerts: false,
  mentionAll: true,
  pinMore: false,
  exportChat: true,
  messageNumber: true,
  savedPanel: true,
  quickReplies: true,
  hdPhotos: false,
  chatTheme: 'Default' as Theme,
  privacyBlur: false,
  hiddenReadTicks: true,
  noReadReceipts: false,
  noStatusSeen: false,
  hideTyping: false,
  hideOnline: false,
  spoofDevice: 'Web' as Device,
  unlimitedForward: false,
  noForwardLabel: false,
  revokeAnytime: false,
};

export type FeatureKey = keyof typeof DEFAULTS;
export type Settings = typeof DEFAULTS;

/** Settings picked from a list. Their default is the choice that changes nothing, so it means off. */
export const CHOICES: Partial<Record<FeatureKey, readonly string[]>> = { spoofDevice: DEVICES, chatTheme: THEMES };

export const isOn = (s: Settings, key: FeatureKey) => (CHOICES[key] ? s[key] !== DEFAULTS[key] : !!s[key]);

export const FEATURES: FeatureInfo[] = [
  { key: 'keepDeleted', group: 'messages', label: 'Keep deleted messages', short: 'Keep deleted', hint: 'Messages and statuses deleted for everyone stay, with a note. Includes admin deletes and your own from other devices. Saved for good: see Saved messages.' },
  { key: 'keepEdited', group: 'messages', label: 'Keep edited messages', short: 'Keep edited', hint: 'Every earlier text shows on the message, saved for good.' },
  { key: 'keepViewOnce', group: 'messages', label: 'Keep view-once media', short: 'Keep view once', hint: 'View-once photos, videos and voice messages open on WhatsApp Web like normal ones: the extension asks your phone to send them here. Works for the last 14 days; your phone must be online.' },
  { key: 'senderDevice', group: 'messages', label: 'Show sender device', short: 'Sender device', hint: 'An iPhone, Android or computer icon beside each message.' },
  { key: 'exactTime', group: 'messages', label: 'Exact time', hint: 'Date and time to the second on each message. Hover your own message for when it was delivered and read.' },
  { key: 'saveStatus', group: 'messages', label: 'Save statuses', hint: 'A Save button on photos and videos in the status viewer.' },
  { key: 'onlineAlerts', group: 'chats', label: 'Online alerts', hint: 'Tap the bell in a chat to get a notification when that person comes online, and a green dot in the chat list. May not work while your own online status or last seen is hidden.' },
  { key: 'mentionAll', group: 'chats', label: '@admins', hint: 'Type @admins in a group to mention every admin. For everyone, use WhatsApp\'s own @all.' },
  { key: 'pinMore', group: 'chats', label: 'Pin up to 20 chats', short: 'Pin 20 chats', hint: 'Lifts the limit of 3 pinned chats. Pins sync to your phone.' },
  { key: 'exportChat', group: 'chats', label: 'Export chat', hint: 'A button in the chat header saves the loaded messages as a text file, or as a ZIP with their photos, videos, voice messages and documents. Scroll up first to include older ones.' },
  { key: 'messageNumber', group: 'chats', label: 'Message a number', short: 'Chat a number', hint: 'A button above the chat list: type a phone number with country code and its chat opens, without saving it as a contact.' },
  { key: 'savedPanel', group: 'chats', label: 'Saved messages panel', short: 'Saved panel', hint: 'A button above the chat list shows your saved messages on WhatsApp Web, with their photos, videos and voice messages. Open one to jump to it in its chat.' },
  { key: 'quickReplies', group: 'chats', label: 'Quick replies', hint: 'Type / in a chat to pick one of your saved replies, or to add and edit them. Picking one fills in the message; you still press Enter to send. {name}, {date} and {time} in a reply become the contact\'s first name, today\'s date and the time.' },
  { key: 'hdPhotos', group: 'chats', label: 'Send photos in HD', short: 'HD photos', hint: 'Every photo you attach is sent in HD, 2560 pixels on its long side. Smaller photos are enlarged, which adds no detail, and larger ones are reduced. Uses more data.' },
  { key: 'chatTheme', group: 'chats', label: 'Chat theme', short: 'Theme', hint: 'Colors your chats with one of WhatsApp\'s own themes, which it has not released on WhatsApp Web yet. Only you see it. Your saved wallpapers are not changed.' },
  { key: 'privacyBlur', group: 'privacy', label: 'Privacy blur', hint: 'Blurs names, photos, previews and messages until you point at them. Turn it on and off on WhatsApp Web with Alt+B.' },
  { key: 'hiddenReadTicks', group: 'privacy', label: 'Blue ticks with receipts off', short: 'Hidden blue ticks', hint: 'See when people read your messages after you turn off read receipts on your phone.' },
  { key: 'noReadReceipts', group: 'privacy', label: 'Read without blue ticks', short: 'Read unseen', hint: 'Open chats without telling the sender you read them.' },
  { key: 'noStatusSeen', group: 'privacy', label: 'View statuses unseen', short: 'Statuses unseen', hint: 'Watch statuses without appearing in the viewer list.' },
  { key: 'hideTyping', group: 'privacy', label: 'Hide typing', hint: 'Others don\'t see "typing…" or "recording audio…" from you.' },
  { key: 'hideOnline', group: 'privacy', label: 'Hide online', hint: 'Others don\'t see you online while WhatsApp Web is open.' },
  { key: 'spoofDevice', group: 'privacy', label: 'Appear as', short: 'Send as', hint: 'The device your messages seem sent from, for extensions that show the sender\'s device: iPhone, Android or Web (no change). Only new messages; WhatsApp itself still knows you use WhatsApp Web.' },
  { key: 'unlimitedForward', group: 'risky', label: 'Forward to any number of chats', hint: 'Lifts the limit of 5 chats per forward.', risky: true },
  { key: 'noForwardLabel', group: 'risky', label: 'Forward without the label', hint: 'Messages you forward reach others without "Forwarded" or "Forwarded many times". Channel posts keep the channel\'s name, and Meta AI replies keep their label.', risky: true },
  { key: 'revokeAnytime', group: 'risky', label: 'Delete for everyone anytime', hint: 'Lifts the 60-hour limit on deleting your messages for everyone.', risky: true },
];

/** Storage may hold a partial or stale object: keep only known keys, fall back to defaults. */
export function mergeSettings(stored: unknown): Settings {
  const out: Record<string, unknown> = { ...DEFAULTS };
  if (stored && typeof stored === 'object') {
    for (const k of Object.keys(DEFAULTS) as FeatureKey[]) {
      const v = (stored as Record<string, unknown>)[k];
      if (CHOICES[k] ? CHOICES[k].includes(v as string) : typeof v === 'boolean') out[k] = v;
    }
  }
  return out as Settings;
}

/** Feature state the page script reports, shown as a dot in the popup. */
export type Health = 'loading' | 'on' | 'off' | 'missing' | 'error';
export type HealthReport = Partial<Record<FeatureKey, Health>>;
export const HEALTH_TEXT: Record<Health, string> = {
  loading: 'Loading…',
  on: 'Working',
  off: 'Off',
  missing: 'Broken by a WhatsApp update',
  error: 'Failed to start',
};

// Messages over the private MessagePort between content script and page script.
export type ToPage =
  | { type: 'settings'; settings: Settings }
  | { type: 'saved'; entries: Saved[]; removed?: string[]; all?: boolean }
  | { type: 'watch'; ids: string[] }
  | { type: 'quick'; items: QuickReply[] }
  /** Answer to a 'file?' request: no data when the file isn't kept. */
  | { type: 'file'; req: number; mime?: string; data?: ArrayBuffer };
export type FromPage =
  | { type: 'health'; health: HealthReport }
  | { type: 'save'; entry: Saved }
  /** Keep a message's media file (its bytes are transferred, not copied). */
  | { type: 'file'; id: string; mime: string; data: ArrayBuffer }
  | { type: 'file?'; id: string; req: number }
  | { type: 'watch'; ids: string[] }
  | { type: 'quick'; items: QuickReply[] }
  /** Alt+B on WhatsApp Web flips privacy blur. */
  | { type: 'toggle'; key: FeatureKey };

/** Window message types of the one-time handshake that hands over the port. */
export const HANDSHAKE = 'wwe-port';
export const RETRY = 'wwe-port?';
