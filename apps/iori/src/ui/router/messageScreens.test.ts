// @vitest-environment jsdom
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { localStatus, respondToScreen } from '../../testing/screenApi.ts';
import { MessagesScreen } from '../pages/messages.tsx';
import { NotificationsScreen } from '../pages/notifications.tsx';
import type { Screen } from './screenModules.ts';
import { clearShownData } from './shownData.ts';
import { ScreenPath } from './useScreenState.ts';

const FRAME_MS = 16;
const FEDIVERSE = '/messages/fediverse/key-1';
const BLUESKY = '/messages/convo-1';

type Call = Readonly<{ method: string; pathname: string }>;
type Held = Readonly<{ call: Call; release: (response?: Response) => void }>;

let calls: Call[];
let held: Held[];
let holds: (call: Call) => boolean;
let root: ReturnType<typeof createRoot>;
let visits = 0;

const sentBodies: Readonly<Record<string, unknown>> = {
  [FEDIVERSE]: { message: { ...localStatus, id: 'sent', visibility: 'direct', content: '<p>送った文</p>' } },
  [BLUESKY]: {
    message: {
      kind: 'message',
      id: 'sent',
      text: '送った文',
      facets: [],
      hasEmbed: false,
      sharedPost: null,
      reactions: [],
      senderDid: 'did:plc:me',
      sentAt: Date.UTC(2026, 0, 3),
    },
  },
};

const respond = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const call = { method: init?.method ?? 'GET', pathname: new URL(String(input), 'https://iori.test').pathname };
  calls.push(call);
  const answer = () => call.method === 'POST' ? Response.json({}) : respondToScreen(input);
  if (!holds(call)) return answer();
  return await new Promise((resolve) => held.push({ call, release: (response) => resolve(response ?? answer()) }));
};

const settle = (ms = FRAME_MS * 40) => vi.advanceTimersByTimeAsync(ms);
const isSend = ({ method, pathname }: Call) => method === 'POST' && pathname.endsWith('/messages');
const isRead = ({ method, pathname }: Call) => method === 'POST' && pathname.endsWith('/read');

const open = (Screen: Screen, url: string) => {
  window.history.pushState(null, '', url);
  const { pathname } = window.location;
  visits += 1;
  const screen = createElement(Screen as never, { pathname });
  flushSync(() =>
    root.render(
      createElement(ScreenPath.Provider as never, { key: `visit-${visits}`, value: pathname }, screen) as never,
    )
  );
};
const leave = () => open(NotificationsScreen, '/notifications');

const text = () => document.getElementById('root')!.textContent;
const composer = () => document.querySelector('textarea')!;
const write = async (value: string) => {
  composer().value = value;
  composer().dispatchEvent(new Event('input', { bubbles: true }));
  await settle(FRAME_MS);
};
const pressSend = () =>
  composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));

describe('メッセージの画面', () => {
  const scrollTo = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 0, 2, 12) });
    clearShownData();
    sessionStorage.clear();
    calls = [];
    held = [];
    holds = () => false;
    scrollTo.mockClear();
    document.body.innerHTML = '<main><div id="root" data-is-logged-in="true" data-user-id="user-1"></div></main>';
    root = createRoot(document.getElementById('root')!);
    vi.stubGlobal('fetch', respond);
    vi.stubGlobal('scrollTo', scrollTo);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    held.splice(0).forEach(({ release }) => release());
    root.unmount();
    await settle();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe.each([[FEDIVERSE, 'Fediverse の本文'], [BLUESKY, 'Bluesky の会話']])('%s', (url, loadedText) => {
    it('戻ると、応答を待たずに前のメッセージと書きかけの文を、最新の位置から出す', async () => {
      open(MessagesScreen, url);
      await settle();
      await write('書きかけ');
      leave();
      await settle();
      holds = () => true;
      scrollTo.mockClear();

      open(MessagesScreen, url);

      expect(text()).toContain(loadedText);
      expect(composer().value).toBe('書きかけ');
      expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: document.documentElement.scrollHeight }));
    });

    it('離れたら、定期の取得も既読の送信もしない', async () => {
      holds = ({ pathname }) => pathname.startsWith('/api/iori/v1/');
      open(MessagesScreen, url);
      await settle();
      leave();
      holds = () => false;
      held.splice(0).forEach(({ release }) => release());
      await settle();
      expect(calls.filter(isRead)).toEqual([]);
      calls = [];
      await settle(120_000);

      expect(calls.filter(isRead)).toEqual([]);
      expect(calls.filter(({ pathname }) => /conversations|chat\/convos/.test(pathname))).toEqual([]);
    });

    it('開いている間は、既読を送り、定期に取得する', async () => {
      open(MessagesScreen, url);
      await settle();
      expect(calls.filter(isRead)).toHaveLength(1);
      calls = [];
      await settle(31_000);

      expect(calls.filter(({ pathname }) => pathname.endsWith('/messages')).length).toBeGreaterThanOrEqual(2);
    });

    it('送信中に離れて戻っても二重に送らず、届いたら書きかけを消して1件だけ足す', async () => {
      open(MessagesScreen, url);
      await settle();
      await write('送った文');
      holds = isSend;
      pressSend();
      await settle(FRAME_MS);
      leave();
      await settle();
      open(MessagesScreen, url);
      await settle();
      expect(composer().readOnly).toBe(true);
      pressSend();
      await settle(FRAME_MS);
      expect(calls.filter(isSend)).toHaveLength(1);

      held[0]!.release(Response.json(sentBodies[url]));
      await settle();

      expect(composer().value).toBe('');
      expect(composer().readOnly).toBe(false);
      expect(text()!.split('送った文')).toHaveLength(2);
    });

    it('送信に失敗したら、離れて戻っても書いた文を残し、もう一度送れる', async () => {
      open(MessagesScreen, url);
      await settle();
      await write('送った文');
      holds = isSend;
      pressSend();
      await settle(FRAME_MS);
      leave();
      held[0]!.release(Response.json({ error: 'x' }, { status: 502 }));
      await settle();
      open(MessagesScreen, url);
      await settle();

      expect(composer().value).toBe('送った文');
      expect(composer().readOnly).toBe(false);
      expect(document.querySelector('.toast')).not.toBeNull();
    });
  });

  it('会話を開いて一覧へ戻ると、応答を待たずに未読の印を消す', async () => {
    open(MessagesScreen, '/messages');
    await settle();
    const row = () => document.querySelector<HTMLElement>('[data-testid="fediverse-chat-convo"]')!;
    row().addEventListener('click', (event) => event.preventDefault(), { once: true });
    expect(row().textContent).toContain('件の未読');
    row().click();
    open(MessagesScreen, FEDIVERSE);
    await settle();
    holds = () => true;

    open(MessagesScreen, '/messages');

    expect(row().textContent).not.toContain('件の未読');
  });
});
