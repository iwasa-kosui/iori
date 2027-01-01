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
let failure: Response | undefined;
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
  const answer = () => {
    if (failure !== undefined && /conversations|chat\/convos/.test(call.pathname)) return failure.clone();
    return call.method === 'POST' ? Response.json({}) : respondToScreen(input);
  };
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

const fail = (status: number, error: string) => {
  failure = Response.json({ error }, { status });
};
const isToastShown = () => document.querySelector<HTMLElement>('.toast')?.hidden === false;

describe('メッセージの画面', () => {
  const scrollTo = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 0, 2, 12) });
    clearShownData();
    sessionStorage.clear();
    calls = [];
    held = [];
    holds = () => false;
    failure = undefined;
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

    it('残した会話の更新に失敗したら、会話を残して1回だけ知らせる', async () => {
      open(MessagesScreen, url);
      await settle();
      leave();
      await settle();
      fail(502, 'x');
      open(MessagesScreen, url);
      await settle();
      expect(text()).toContain(loadedText);
      expect(isToastShown()).toBe(true);
      await settle(6_000);
      expect(isToastShown()).toBe(false);
      calls = [];

      const shownAgain: boolean[] = [];
      for (let polls = 0; polls < 4; polls += 1) {
        await settle(9_000);
        shownAgain.push(isToastShown());
      }

      expect(calls.filter(({ pathname }) => pathname.endsWith('/messages')).length).toBeGreaterThanOrEqual(2);
      expect(shownAgain).toEqual([false, false, false, false]);
      expect(text()).toContain(loadedText);
    });

    it('更新の失敗が離れた後に届いたら、移った先では知らせない', async () => {
      open(MessagesScreen, url);
      await settle();
      leave();
      await settle();
      holds = ({ pathname }) => /conversations|chat\/convos/.test(pathname);
      open(MessagesScreen, url);
      await settle();
      leave();
      held.splice(0).forEach(({ release }) => release(Response.json({ error: 'x' }, { status: 502 })));
      await settle();

      expect(isToastShown()).toBe(false);
    });
  });

  it.each([
    [FEDIVERSE, 'Fediverse の本文', 400, 'Validation failed: key'],
    [FEDIVERSE, 'Fediverse の本文', 403, 'forbidden'],
    [FEDIVERSE, 'Fediverse の本文', 404, 'Record not found'],
    [BLUESKY, 'Bluesky の会話', 401, 'The access token is invalid'],
    [BLUESKY, 'Bluesky の会話', 403, 'chat_not_permitted'],
    [BLUESKY, 'Bluesky の会話', 404, 'InvalidConvo'],
    [BLUESKY, 'Bluesky の会話', 409, 'Bluesky timeline is disabled'],
  ])(
    '%s の残した会話(%s)を見られない応答(%i %s)なら、会話を消して理由を出す',
    async (url, loadedText, status, error) => {
      open(MessagesScreen, url);
      await settle();
      leave();
      await settle();
      fail(status, error);
      open(MessagesScreen, url);
      expect(text()).toContain(loadedText);
      await settle();
      expect(text()).not.toContain(loadedText);
      expect(document.querySelector('#root [role="alert"]')?.textContent).toBeTruthy();
      expect(document.querySelector('textarea')).toBeNull();
      leave();
      await settle();
      holds = () => true;

      open(MessagesScreen, url);

      expect(text()).not.toContain(loadedText);
    },
  );

  it.each([
    [FEDIVERSE, 'Fediverse の本文', 404, 'Record not found'],
    [BLUESKY, 'Bluesky の会話', 404, 'InvalidConvo'],
  ])('%s を開いている間に会話(%s)が無くなったら、会話を消して理由を出す', async (url, loadedText, status, error) => {
    open(MessagesScreen, url);
    await settle();
    fail(status, error);
    await settle(16_000);

    expect(text()).not.toContain(loadedText);
    expect(document.querySelector('textarea')).toBeNull();
    calls = [];
    await settle(60_000);
    expect(calls).toEqual([]);
  });

  it.each([
    ['/messages', 'fediverse-section', 'fediverse-chat-convo'],
    ['/messages?tab=bluesky', 'bluesky-section', 'bluesky-chat-convo'],
  ])('%s の一覧を見る権限が無くなったら、残した一覧を消して理由を出す', async (url, section, row) => {
    const rows = () => document.querySelectorAll(`[data-testid="${section}"] [data-testid="${row}"]`);
    open(MessagesScreen, url);
    await settle();
    expect(rows()).toHaveLength(1);
    leave();
    await settle();
    fail(403, 'forbidden');

    open(MessagesScreen, url);
    await settle();

    expect(rows()).toHaveLength(0);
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
