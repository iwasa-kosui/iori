export type CommandId =
  | 'next'
  | 'previous'
  | 'top'
  | 'bottom'
  | 'open'
  | 'reply'
  | 'like'
  | 'repost'
  | 'quote'
  | 'bookmark'
  | 'react'
  | 'compose'
  | 'search'
  | 'refresh'
  | 'help'
  | 'escape'
  | 'goHome'
  | 'goNotifications'
  | 'goMessages'
  | 'goBookmarks'
  | 'goLikes'
  | 'goSettings'
  | 'goProfile';

export type ShortcutGroup = 'move' | 'post' | 'general' | 'go';

export const SHORTCUT_GROUPS: readonly Readonly<{ group: ShortcutGroup; label: string }>[] = [
  { group: 'move', label: '一覧' },
  { group: 'post', label: '投稿の操作' },
  { group: 'general', label: '全般' },
  { group: 'go', label: '画面の移動' },
];

export type Stroke = readonly [string] | readonly [string, string];

export type Shortcut = Readonly<{
  command: CommandId;
  group: ShortcutGroup;
  description: string;
  strokes: readonly Stroke[];
}>;

export const SHORTCUTS: readonly Shortcut[] = [
  { command: 'next', group: 'move', description: '次の項目', strokes: [['j']] },
  { command: 'previous', group: 'move', description: '前の項目', strokes: [['k']] },
  { command: 'open', group: 'move', description: '開く', strokes: [['Enter'], ['o']] },
  { command: 'top', group: 'move', description: '先頭の項目', strokes: [['g', 'g']] },
  { command: 'bottom', group: 'move', description: '末尾の項目', strokes: [['G']] },
  { command: 'reply', group: 'post', description: '返信', strokes: [['r'], ['p']] },
  { command: 'like', group: 'post', description: 'いいね', strokes: [['l']] },
  { command: 'repost', group: 'post', description: 'リポスト', strokes: [['t']] },
  { command: 'quote', group: 'post', description: '引用', strokes: [['q']] },
  { command: 'bookmark', group: 'post', description: 'ブックマーク', strokes: [['b']] },
  { command: 'react', group: 'post', description: 'リアクション', strokes: [['e']] },
  { command: 'compose', group: 'general', description: '新しい投稿', strokes: [['n']] },
  { command: 'search', group: 'general', description: '検索', strokes: [['/']] },
  { command: 'refresh', group: 'general', description: '新しい投稿の読み込み', strokes: [['.']] },
  { command: 'help', group: 'general', description: 'ショートカットの一覧', strokes: [['?']] },
  { command: 'escape', group: 'general', description: '選択の解除、閉じる', strokes: [['Escape']] },
  { command: 'goHome', group: 'go', description: 'ホーム', strokes: [['g', 'h']] },
  { command: 'goNotifications', group: 'go', description: '通知', strokes: [['g', 'n']] },
  { command: 'goMessages', group: 'go', description: 'メッセージ', strokes: [['g', 'm']] },
  { command: 'goBookmarks', group: 'go', description: 'ブックマーク', strokes: [['g', 'b']] },
  { command: 'goLikes', group: 'go', description: 'いいね', strokes: [['g', 'l']] },
  { command: 'goSettings', group: 'go', description: '設定', strokes: [['g', 's']] },
  { command: 'goProfile', group: 'go', description: 'プロフィール', strokes: [['g', 'p']] },
];

export const REPEATABLE_COMMANDS: ReadonlySet<CommandId> = new Set(['next', 'previous']);

/** 画面に出すキーの刻印。Shift を使う文字は2つに分ける */
export const keyCaps = (key: string): readonly string[] => {
  if (key === 'Escape') return ['Esc'];
  return key === 'G' ? ['Shift', 'G'] : [key];
};
