// Privacy features, and the limits WhatsApp uses against spam ("Use with care").

import { msgIdForDevice, ownMsgKeys } from '../../shared/logic';
import { addStyle } from '../dom';
import { block, override, patch, type Feature } from '../wa';

export const PRIVACY_FEATURES: Feature[] = [
  {
    // Blur what people around you could read; pointing at something shows it. Alt+B (main-world.ts) flips it.
    key: 'privacyBlur',
    needs: {},
    enable: () => {
      const blur = ['#pane-side [role=row]', '#pane-side [role=listitem]', '#main header', '#main [data-id]', '#main footer [contenteditable]'];
      return addStyle(`${blur.join(',')}{filter:blur(7px);transition:filter .15s ease}
${blur.map((s) => `${s}:hover`).join(',')},#main footer [contenteditable]:focus{filter:none}`);
    },
  },
  {
    // With read receipts off, WhatsApp still gets the contact's "read" receipt but doesn't show
    // it. Feed it to the receipt batcher as well, so our messages turn blue.
    key: 'hiddenReadTicks',
    needs: { WAWebHandleDirectChatReceipt: 'handleChatSimpleReceipt', WAWebMessageReceiptBatcher: 'receiptBatcher', WAWebAck: 'ACK' },
    enable: (m) =>
      patch(m.WAWebHandleDirectChatReceipt, 'handleChatSimpleReceipt', (orig) =>
        function (this: unknown, ...args: any[]) {
          const r = args[0];
          const READ = m.WAWebAck.ACK.READ;
          if (r?.ack === READ && (r.from?.server === 'c.us' || r.from?.server === 'lid') && Array.isArray(r.externalIds)) {
            try {
              m.WAWebMessageReceiptBatcher.receiptBatcher.acceptOtherReceipt({
                ack: READ,
                ts: r.ts,
                receiverId: r.from,
                msgKeys: ownMsgKeys(r.from._serialized, r.externalIds),
                isSender: false,
              });
            } catch (e) {
              console.warn('[WWE] could not apply read receipt', e);
            }
          }
          return orig.apply(this, args);
        },
      ),
  },
  {
    // Read receipts for chats (and for edits) are sent by one job; skip it. Messages still show as read here.
    key: 'noReadReceipts',
    needs: { WAWebSendReadReceiptJob: 'markChatRead' },
    enable: (m) => block(m.WAWebSendReadReceiptJob, ['markChatRead', 'markEditedMsgsRead']),
  },
  {
    key: 'noStatusSeen',
    needs: { WAWebSendReadReceiptJob: 'markStatusRead' },
    enable: (m) => block(m.WAWebSendReadReceiptJob, ['markStatusRead']),
  },
  {
    key: 'hideTyping',
    needs: { WAWebChatStateBridge: 'sendChatStateComposing' },
    enable: (m) => block(m.WAWebChatStateBridge, ['sendChatStateComposing', 'sendChatStateRecording']),
  },
  {
    // Never announce "available", and go unavailable right away. Blocked at both the action and the bridge below it.
    key: 'hideOnline',
    needs: { WAWebPresenceChatAction: 'sendPresenceAvailable', WAWebContactPresenceBridge: 'setPresenceAvailable' },
    enable: (m) => {
      const undo = [block(m.WAWebPresenceChatAction, ['sendPresenceAvailable']), block(m.WAWebContactPresenceBridge, ['setPresenceAvailable'])];
      try {
        void Promise.resolve(m.WAWebPresenceChatAction.sendPresenceUnavailable?.()).catch(() => {});
      } catch (e) {
        console.warn('[WWE] could not go offline', e);
      }
      return () => undo.forEach((u) => u());
    },
  },
  {
    // Extensions guess the device from the message ID (deviceFromMsgId), so make new IDs look like the picked device's.
    key: 'spoofDevice',
    needs: { WAWebMsgKeyNewId: 'getMsgKeyNewSHA256Id' },
    enable: (m, settings) =>
      patch(m.WAWebMsgKeyNewId, 'getMsgKeyNewSHA256Id', (orig) =>
        async function (this: unknown, ...args: any[]) {
          return msgIdForDevice(await orig.apply(this, args), settings().spoofDevice);
        },
      ),
  },
  {
    key: 'unlimitedForward',
    needs: { WAWebServerPropConstants: 'MULTICAST_LIMIT_GLOBAL' },
    enable: (m) => override(m.WAWebServerPropConstants, 'MULTICAST_LIMIT_GLOBAL', Infinity),
  },
  {
    key: 'revokeAnytime',
    needs: { WAWebRevokeMsgConstants: 'REVOKE_WINDOW' },
    enable: (m) => override(m.WAWebRevokeMsgConstants, 'REVOKE_WINDOW', Infinity),
  },
];
