/** プロフィールを Bluesky にも反映するかの選択。pending は、選んでからまだ反映していない状態 */
export type BlueskySyncChoice = Readonly<{ kind: 'off' }> | Readonly<{ kind: 'on'; pending: boolean }>;

const off: BlueskySyncChoice = { kind: 'off' };

const toggle = (checked: boolean): BlueskySyncChoice => checked ? { kind: 'on', pending: true } : off;

const synced = (choice: BlueskySyncChoice): BlueskySyncChoice =>
  choice.kind === 'on' ? { kind: 'on', pending: false } : choice;

/** 「元に戻す」は、まだ反映していない選択だけを取り消す */
const discard = (choice: BlueskySyncChoice): BlueskySyncChoice => choice.kind === 'on' && choice.pending ? off : choice;

const needsSave = (choice: BlueskySyncChoice): boolean => choice.kind === 'on' && choice.pending;

export const BlueskySyncChoice = { off, toggle, synced, discard, needsSave } as const;
