// @vitest-environment jsdom
import type { FC } from 'hono/jsx';
import { createElement, flushSync } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { localStatus, respondToScreen } from '../../testing/screenApi.ts';
import { PostForm } from '../components/PostForm.tsx';
import { replaceDefaultPostVisibility } from '../hooks/useDefaultPostVisibility.ts';
import { ArticlesScreen } from '../pages/articles.tsx';
import { FederatedTimelineScreen } from '../pages/federatedTimeline.tsx';
import { screenStore } from './screenStore.ts';
import { ScreenPath } from './useScreenState.ts';

const wait = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

const PostScreen: FC = () => createElement(PostForm as never, { id: 'post', onPosted: () => {} }) as never;

let root: ReturnType<typeof createRoot>;
let sent: string[];
let respondToSend: (response: Response) => void;
let visits = 0;

const open = async (pathname: string, Screen: FC) => {
  window.history.replaceState(null, '', pathname);
  visits += 1;
  flushSync(() =>
    root.render(
      createElement(
        ScreenPath.Provider as never,
        { key: `visit-${visits}`, value: pathname },
        createElement(Screen as never, {}),
      ) as never,
    )
  );
  await wait();
};
const leave = () => open('/search', () => createElement('p', {}, '検索') as never);

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('#root button')].find(({ textContent }) =>
    textContent?.trim() === label
  )!;
/** 入力欄にも選択欄にも使う。hono は、どちらの onChange も input で呼ぶ */
const enter = async (selector: string, value: string) => {
  const field = find<HTMLInputElement | HTMLSelectElement>(selector);
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await wait();
};
// hono の form は、利用者の操作でない submit では detail を読む
const submit = async (selector: string) => {
  find(selector).dispatchEvent(new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }));
  await wait();
};

describe('送信中に画面を離れて戻ったとき', () => {
  beforeEach(() => {
    sent = [];
    screenStore.clear();
    replaceDefaultPostVisibility('public');
    document.body.innerHTML = '<div id="root" data-is-logged-in="true" data-user-id="user-1"></div>';
    root = createRoot(document.getElementById('root')!);
    Object.assign(HTMLDialogElement.prototype, { showModal: () => {}, close: () => {} });
    vi.stubGlobal('scrollTo', () => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return Promise.resolve(respondToScreen(input));
      sent.push(input);
      return new Promise<Response>((resolve) => (respondToSend = resolve));
    });
  });

  afterEach(async () => {
    root.unmount();
    await wait();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('投稿', () => {
    const draft = () => ({
      content: find<HTMLTextAreaElement>('textarea').value,
      warning: document.querySelector<HTMLInputElement>('input[name=spoiler_text]')?.value,
      visibility: find<HTMLSelectElement>('select[name=visibility]').value,
      destination: find<HTMLSelectElement>('select[name=destination]').value,
    });
    const initial = async () => {
      await open('/', PostScreen);
      return draft();
    };
    const send = async () => {
      find<HTMLButtonElement>('button[aria-label=注意書き]').click();
      await wait();
      await enter('textarea', '送る本文');
      await enter('input[name=spoiler_text]', '注意');
      await enter('select[name=destination]', 'fediverse');
      await enter('select[name=visibility]', 'private');
      await submit('#post');
    };

    it('終わるまで、もう一度投稿できない', async () => {
      await initial();
      await send();
      await leave();
      await open('/', PostScreen);
      expect(button('投稿する').disabled).toBe(true);
      await submit('#post');

      expect(sent).toEqual(['/api/v1/statuses']);
      respondToSend(Response.json(localStatus));
    });

    it('成功したら、下書きのすべての項目を初期値に戻す', async () => {
      const before = await initial();
      await send();
      await leave();
      await open('/', PostScreen);
      expect(draft()).toEqual({
        content: '送る本文',
        warning: '注意',
        visibility: 'private',
        destination: 'fediverse',
      });

      respondToSend(Response.json(localStatus));
      await wait();

      expect(draft()).toEqual(before);
    });

    it('戻った後にもう一度離れてから成功しても、次に開いた下書きは初期値にする', async () => {
      const before = await initial();
      await send();
      await leave();
      await open('/', PostScreen);
      await leave();
      respondToSend(Response.json(localStatus));
      await wait();

      await open('/', PostScreen);

      expect(draft()).toEqual(before);
    });

    it('失敗したら、本文を残して、もう一度投稿できるようにする', async () => {
      await initial();
      await send();
      await leave();
      await open('/', PostScreen);
      respondToSend(Response.json({ error: 'x' }, { status: 500 }));
      await wait();

      expect(draft().content).toBe('送る本文');
      expect(button('投稿する').disabled).toBe(false);
    });
  });

  it('記事の作成が終わるまで、もう一度作成できず、成功したら入力を消す', async () => {
    const openDialog = async () => {
      await open('/articles', ArticlesScreen);
      button('新規作成').click();
      await wait();
    };
    await openDialog();
    await enter('#article-post-id', 'post-9');
    await enter('#article-title', '新しい題名');
    button('作成').click();
    await wait();
    await leave();
    await openDialog();
    expect(button('作成中...').disabled).toBe(true);

    respondToSend(
      Response.json({ article: { articleId: 'article-9', title: '新しい題名', status: 'draft', createdAt: 1 } }),
    );
    await wait();

    expect(document.querySelector('#article-title')).toBeNull();
    expect(document.getElementById('root')!.textContent).toContain('新しい題名');
    button('新規作成').click();
    await wait();
    expect(find<HTMLInputElement>('#article-title').value).toBe('');
  });

  it('リレーの追加が終わるまで、もう一度追加できず、成功したら入力を消す', async () => {
    const openDialog = async () => {
      await open('/federated', FederatedTimelineScreen);
      if (document.querySelector('#federated-relay-uri') === null) button('リレーを追加').click();
      await wait();
    };
    await openDialog();
    await enter('#federated-relay-uri', 'https://relay.example/actor');
    await submit('form:has(#federated-relay-uri)');
    await leave();
    await openDialog();
    expect(button('追加中...').disabled).toBe(true);

    respondToSend(Response.json({ follow: 'sent' }));
    await wait();

    expect(find<HTMLInputElement>('#federated-relay-uri').value).toBe('');
  });
});
