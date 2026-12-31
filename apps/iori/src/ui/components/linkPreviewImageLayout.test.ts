import { describe, expect, it } from 'vitest';

import { linkPreviewImageLayoutOf } from './linkPreviewImageLayout.ts';

describe('linkPreviewImageLayoutOf', () => {
  it.each([
    { width: 1200, height: 630 },
    { width: 1280, height: 720 },
    { width: 1500, height: 1000 },
  ])('横長の画像 ($width×$height) は、左右が切れないように横長の枠に置く', (size) => {
    expect(linkPreviewImageLayoutOf(size)).toBe('wide');
  });

  it.each([
    { width: 400, height: 400 },
    { width: 1024, height: 768 },
    { width: 600, height: 900 },
  ])('正方形に近い画像と縦長の画像 ($width×$height) は、上下が大きく切れないように正方形の枠に置く', (size) => {
    expect(linkPreviewImageLayoutOf(size)).toBe('compact');
  });

  it('寸法を読めない画像は横長とみなす', () => {
    expect(linkPreviewImageLayoutOf({ width: 0, height: 0 })).toBe('wide');
  });
});
