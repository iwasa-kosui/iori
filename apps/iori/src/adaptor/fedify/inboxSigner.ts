import type { Message } from '@fedify/fedify';

import { RelayKeyUri } from '../../domain/relay/relayUri.ts';

const KEY_ID_PARAMETER = /\bkeyid="([^"]+)"/i;
const MESSAGE_PROPERTY = 'ioriSignerKeyUri';

export const signerKeyUriOf = (headers: Headers): RelayKeyUri | undefined => {
  const signature = headers.get('Signature-Input') ?? headers.get('Signature');
  const keyId = signature === null ? undefined : KEY_ID_PARAMETER.exec(signature)?.[1];
  return keyId === undefined || !URL.canParse(keyId) ? undefined : RelayKeyUri.orThrow(new URL(keyId).href);
};

// 処理の単位は、受信では1リクエスト、Queue では1メッセージ
export type InboxSigner = Readonly<{
  get: () => RelayKeyUri | undefined;
  set: (keyUri: RelayKeyUri | undefined) => void;
}>;

export const createInboxSigner = (): InboxSigner => {
  let current: RelayKeyUri | undefined;
  return {
    get: () => current,
    set: (keyUri) => {
      current = keyUri;
    },
  };
};

export const attachInboxSigner = (message: Message, keyUri: RelayKeyUri | undefined): Message =>
  message.type === 'inbox' && keyUri !== undefined ? { ...message, [MESSAGE_PROPERTY]: keyUri } as Message : message;

export const readInboxSigner = (message: unknown): RelayKeyUri | undefined => {
  const value = (message as Readonly<Record<string, unknown>> | undefined)?.[MESSAGE_PROPERTY];
  const parsed = RelayKeyUri.parse(value);
  return parsed.ok ? parsed.val : undefined;
};
