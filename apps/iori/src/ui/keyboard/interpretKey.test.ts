import { describe, expect, it } from 'vitest';

import { Chord, type KeyContext, type KeyPress } from './interpretKey.ts';
import { type CommandId, SHORTCUTS } from './shortcuts.ts';

const all: ReadonlySet<CommandId> = new Set(SHORTCUTS.map((shortcut) => shortcut.command));

const press = (key: string, overrides: Partial<KeyPress> = {}): KeyPress => ({
  key,
  keyCode: 0,
  isComposing: false,
  hasModifier: false,
  repeat: false,
  ...overrides,
});

const context = (overrides: Partial<KeyContext> = {}): KeyContext => ({
  focus: 'other',
  isBlocked: false,
  now: 0,
  available: all,
  ...overrides,
});

const commandOf = (key: string, keyOverrides?: Partial<KeyPress>, contextOverrides?: Partial<KeyContext>) => {
  const result = Chord.press(Chord.idle, press(key, keyOverrides), context(contextOverrides));
  return result.kind === 'run' ? result.command : undefined;
};

/** 時刻を進めながら続けて押し、実行した操作を並べる */
const run = (keys: readonly (readonly [string, number])[], available = all) => {
  let chord = Chord.idle;
  const commands: CommandId[] = [];
  const kinds: string[] = [];
  for (const [key, now] of keys) {
    const result = Chord.press(chord, press(key), context({ now, available }));
    chord = result.chord;
    kinds.push(result.kind);
    if (result.kind === 'run') commands.push(result.command);
  }
  return { commands, kinds };
};

describe('キーの解釈', () => {
  it.each(
    [
      ['j', 'next'],
      ['k', 'previous'],
      ['o', 'open'],
      ['Enter', 'open'],
      ['r', 'reply'],
      ['p', 'reply'],
      ['l', 'like'],
      ['t', 'repost'],
      ['q', 'quote'],
      ['b', 'bookmark'],
      ['e', 'react'],
      ['G', 'bottom'],
      ['n', 'compose'],
      ['/', 'search'],
      ['.', 'refresh'],
      ['?', 'help'],
      ['Escape', 'escape'],
    ] as const,
  )('%s は %s', (key, command) => {
    expect(commandOf(key)).toBe(command);
  });

  it('Cmd、Ctrl、Alt を押しているときは何もしない', () => {
    expect(commandOf('l', { hasModifier: true })).toBeUndefined();
  });

  it('日本語の変換中は何もしない', () => {
    expect(commandOf('j', { isComposing: true })).toBeUndefined();
    expect(commandOf('j', { keyCode: 229 })).toBeUndefined();
  });

  it('入力欄や SELECT にフォーカスがあるときは何もしない', () => {
    expect(commandOf('j', {}, { focus: 'text' })).toBeUndefined();
  });

  it('メニュー、リアクションの選択、ダイアログの間は何もしない', () => {
    expect(commandOf('j', {}, { isBlocked: true })).toBeUndefined();
  });

  it('リンクやボタンの Enter は既定の動作に任せ、ほかのキーは使える', () => {
    expect(commandOf('Enter', {}, { focus: 'control' })).toBeUndefined();
    expect(commandOf('j', {}, { focus: 'control' })).toBe('next');
  });

  it('長押しは移動だけを繰り返す', () => {
    expect(commandOf('j', { repeat: true })).toBe('next');
    expect(commandOf('l', { repeat: true })).toBeUndefined();
  });

  it('使えない操作は実行しない', () => {
    expect(commandOf('n', {}, { available: new Set<CommandId>(['next']) })).toBeUndefined();
  });
});

describe('g に続けて押すキー', () => {
  it.each(
    [
      ['g', 'top'],
      ['h', 'goHome'],
      ['n', 'goNotifications'],
      ['m', 'goMessages'],
      ['b', 'goBookmarks'],
      ['l', 'goLikes'],
      ['s', 'goSettings'],
      ['p', 'goProfile'],
    ] as const,
  )('g %s は %s', (second, command) => {
    expect(run([['g', 0], [second, 500]]).commands).toEqual([command]);
  });

  it('待っている間は、ほかの割り当てを動かさない', () => {
    const result = run([['g', 0], ['j', 100]]);

    expect(result.commands).toEqual([]);
    expect(result.kinds).toEqual(['consume', 'consume']);
  });

  it('1秒を過ぎたら、次のキーは単独の割り当てになる', () => {
    expect(run([['g', 0], ['l', 1001]]).commands).toEqual(['like']);
  });

  it('Shift を押しても待ちを続ける', () => {
    expect(run([['g', 0], ['Shift', 100], ['h', 200]]).commands).toEqual(['goHome']);
  });

  it('移動先が1つも無ければ待たない', () => {
    expect(run([['g', 0], ['j', 100]], new Set<CommandId>(['next'])).commands).toEqual(['next']);
  });
});
