// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { savedKind, screenStore } from './screenStore.ts';
import { isLeftByViewer, watchViewer } from './viewerWatch.ts';

const save = () =>
  screenStore.save(
    { screenKey: '/', name: 'list', owner: Symbol('owner'), value: 1, kind: savedKind<number>() },
    screenStore.epoch(),
  );

describe('利用者の変更', () => {
  it.each<readonly [string, string | undefined, boolean]>([
    ['user-1', 'user-1', false],
    ['user-1', 'user-2', true],
    ['user-1', '', true],
    ['user-1', undefined, false],
    ['', 'user-1', false],
  ])('文書の利用者 %s、最後に開いた利用者 %s', (viewer, stored, expected) => {
    expect(isLeftByViewer(viewer, stored)).toBe(expected);
  });

  describe('別のタブで利用者が変わったとき', () => {
    beforeEach(() => {
      document.body.innerHTML = '<div id="root" data-is-logged-in="true" data-user-id="user-1"></div>';
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => vi.restoreAllMocks());

    it('残した画面を捨て、読み直すまで中身を隠す', () => {
      watchViewer();
      expect(localStorage.getItem('iori:viewer')).toBe('user-1');
      save();
      sessionStorage.setItem('iori:response-cache:user-1:/api', '{}');

      window.dispatchEvent(new StorageEvent('storage', { key: 'iori:viewer', newValue: '' }));

      expect(screenStore.has('/')).toBe(false);
      expect(sessionStorage.length).toBe(0);
      expect(document.body.hidden).toBe(true);
    });
  });
});
