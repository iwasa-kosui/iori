// @vitest-environment jsdom
import { createElement } from 'hono/jsx/dom';
import { createRoot } from 'hono/jsx/dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { respondToScreen } from '../../../testing/screenApi.ts';
import { screenStore } from '../../router/screenStore.ts';
import { AccountSettingsPage } from './pages.tsx';
import { RecoveryCodesPanel } from './RecoveryCodesPanel.tsx';

const wait = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));
const dialog = () => document.querySelector('dialog');
const isWarned = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

let root: ReturnType<typeof createRoot>;
const submitted = vi.fn<() => void>();

const open = async (hasUnsavedCodes: boolean) => {
  root.render(
    createElement(
      'div',
      {},
      createElement(AccountSettingsPage as never, { facts: {} }),
      hasUnsavedCodes ? createElement(RecoveryCodesPanel as never, { codes: ['code-1'], onClose: () => {} }) : null,
    ) as never,
  );
  await wait();
};
/** 送信をブラウザーに任せたら true を返す */
const signOut = async (): Promise<boolean> => {
  const form = document.querySelector('form[action="/auth/sign-out"]')!;
  const isSent = form.dispatchEvent(new CustomEvent('submit', { bubbles: true, cancelable: true, detail: {} }));
  await wait();
  return isSent;
};
const answer = async (label: string) => {
  // 二度押しで確定させないための時間を過ぎた後に押す
  vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1000);
  [...document.querySelectorAll('dialog button')].find(({ textContent }) => textContent === label)!
    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await wait();
};

describe('ログアウト', () => {
  beforeEach(() => {
    // 確認の部品は、最初に置いた要素を使い続ける
    document.getElementById('root')?.remove();
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="root" data-is-logged-in="true" data-user-id="user-1"></div>',
    );
    root = createRoot(document.getElementById('root')!);
    submitted.mockClear();
    Object.assign(HTMLDialogElement.prototype, { showModal: () => {}, close: () => {} });
    vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(submitted);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (input: string) => respondToScreen(input));
  });

  afterEach(async () => {
    root.unmount();
    await wait();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('控えていない復旧コードがあれば、内容に合う文で確認し、キャンセルすれば送信も破棄もしない', async () => {
    const epoch = screenStore.epoch();
    await open(true);

    expect(await signOut()).toBe(false);
    expect(dialog()?.textContent).toContain('復旧コード');
    expect(dialog()?.textContent).not.toContain('入力した内容');
    await answer('キャンセル');

    expect(submitted).not.toHaveBeenCalled();
    expect(screenStore.epoch()).toBe(epoch);
    expect(isWarned()).toBe(true);
  });

  it('同意したら、もう一度警告せずに送信する', async () => {
    await open(true);
    await signOut();
    await answer('離れる');

    expect(submitted).toHaveBeenCalledTimes(1);
    expect(isWarned()).toBe(false);
  });

  it('控えるものが無ければ、確認せずに送信する', async () => {
    const epoch = screenStore.epoch();
    await open(false);

    expect(await signOut()).toBe(true);
    expect(dialog()).toBeNull();
    expect(screenStore.epoch()).toBeGreaterThan(epoch);
  });
});
