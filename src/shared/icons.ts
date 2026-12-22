// Icons for the settings page and popup, as in Glassgram's icons.ts: one 24px grid, 1.8 stroke, round
// caps. Each group has one; a feature without its own uses its group's.

import type { FeatureKey, GroupKey } from './settings';

export const GROUP_ICON: Record<GroupKey, string> = {
  messages: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/>',
  chats: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>',
  privacy: '<path d="M12 3.5 5 6v5.5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6Z"/>',
  risky: '<path d="M12 3 2.5 20h19Z"/><path d="M12 10v4M12 17h.01"/>',
};

const FEATURE_ICON: Partial<Record<FeatureKey, string>> = {
  // a message with a "deleted" sign
  keepDeleted: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/><circle cx="12" cy="11" r="3"/><path d="m9.9 13.1 4.2-4.2"/>',
  // a pencil
  keepEdited: '<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',
  // a dashed ring with a 1
  keepViewOnce: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3.2 2.2"/><path d="M10.5 9.5 12.5 8v8"/>',
  // a screen and a phone
  senderDevice: '<rect x="2.5" y="5" width="12" height="9" rx="1.5"/><path d="M6.5 18h4M8.5 14v4"/><rect x="16.5" y="8" width="5" height="11" rx="1.2"/>',
  // a clock
  exactTime: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  // a status ring with a download arrow
  saveStatus: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3.2 2.2"/><path d="M12 8v7.5"/><path d="m8.8 12.5 3.2 3.2 3.2-3.2"/>',
  // a bell
  onlineAlerts: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  // an @
  mentionAll: '<circle cx="12" cy="12" r="3.5"/><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.4 6.8"/>',
  // a pin
  pinMore: '<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3Z"/><path d="M12 14v6"/>',
  // a download arrow
  exportChat: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/>',
  // a phone
  messageNumber: '<path d="M5 4.5h3l1.5 4-2 1.5a10 10 0 0 0 4.5 4.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 3 6.5a2 2 0 0 1 2-2Z"/>',
  // a bookmark
  savedPanel: '<path d="M6 3.5h12v17l-6-4-6 4Z"/>',
  // a message with a bolt
  quickReplies: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/><path d="m12.8 7.5-2.6 4h3.6l-2.6 4"/>',
  // a photo with a sparkle
  hdPhotos: '<path d="M13 4.5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V12"/><path d="m4 16 4.5-4.5 7.5 8"/><path d="M18.5 2.5v6M15.5 5.5h6"/>',
  // a palette
  chatTheme: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 2-.9 2-1.8 0-1.3-1-1.6-1-2.7 0-.9.7-1.5 1.7-1.5h2.3a3.5 3.5 0 0 0 3.5-3.5c0-4.2-3.8-7.5-8.5-7.5Z"/><path d="M7.5 12h.01M9.5 8h.01M14.5 8h.01"/>',
  // a crossed-out eye
  privacyBlur: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/>',
  // two ticks
  hiddenReadTicks: '<path d="m2.5 12.5 4 4 8-9"/><path d="m11 15.5 1 1 8-9"/>',
  // two ticks, crossed out
  noReadReceipts: '<path d="m2.5 12.5 4 4 8-9"/><path d="m11 15.5 1 1 8-9"/><path d="M4 4l16 16"/>',
  // a status ring, crossed out
  noStatusSeen: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3.2 2.2"/><path d="M6 6l12 12"/>',
  // a message with typing dots
  hideTyping: '<path d="M4.5 18.5 5.6 15A7.5 7.5 0 1 1 9 18.4Z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>',
  // a person with an x
  hideOnline: '<circle cx="10" cy="8" r="3.8"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0"/><path d="m16.5 4.5 4 4M20.5 4.5l-4 4"/>',
  // a phone with a swap arrow
  spoofDevice: '<rect x="3.5" y="3.5" width="10" height="17" rx="2"/><path d="M7.5 17.5h2"/><path d="M17 9.5h4l-2-2.5M21 14.5h-4l2 2.5"/>',
  // a forward arrow
  unlimitedForward: '<path d="m14 5 6 6-6 6"/><path d="M20 11H10a6 6 0 0 0-6 6v1"/>',
  // a forward arrow, crossed out
  noForwardLabel: '<path d="m14 5 6 6-6 6"/><path d="M20 11H10a6 6 0 0 0-6 6v1"/><path d="M4 4l16 16"/>',
  // a bin
  revokeAnytime: '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 12.5h8L17 7"/><path d="M10 11v5M14 11v5"/>',
};

const svg = (paths: string, size: number) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const groupIcon = (g: GroupKey, size = 18) => svg(GROUP_ICON[g], size);
export const featureIcon = (key: FeatureKey, group: GroupKey, size = 16) => svg(FEATURE_ICON[key] ?? GROUP_ICON[group], size);
