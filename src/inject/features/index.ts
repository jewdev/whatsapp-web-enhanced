// Every feature, each a patch on WhatsApp Web's own internal modules. See wa.ts for the Feature shape.

import type { Feature } from '../wa';
import { CHAT_FEATURES } from './chats';
import { MESSAGE_FEATURES } from './messages';
import { PRIVACY_FEATURES } from './privacy';
import { QUICK_REPLIES } from './quick-replies';
import { SAVED_PANEL } from './saved-panel';

export const FEATURES: Feature[] = [...MESSAGE_FEATURES, ...CHAT_FEATURES, SAVED_PANEL, QUICK_REPLIES, ...PRIVACY_FEATURES];
