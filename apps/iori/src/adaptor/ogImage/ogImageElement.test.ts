import { describe, expect, it } from 'vitest';

import { buildOgImageElement } from './ogImageElement.ts';

// カードの高さから、上下の余白とサイト名の行を引いた高さ
const TITLE_MAX_HEIGHT = 340;

const titleStyle = (length: number) =>
  buildOgImageElement('あ'.repeat(length), 'iori').props.children.props.children[0].props.style;

describe('OGP 画像の題名', () => {
  it('長い題名ほど文字を小さくする', () => {
    expect(titleStyle(120).fontSize).toBeLessThan(titleStyle(20).fontSize);
    expect(titleStyle(200).fontSize).toBeLessThanOrEqual(titleStyle(120).fontSize);
  });

  it.each([20, 120, 200, 1000])('%i 文字の題名でも、行数を限ってカードに収める', (length) => {
    const { fontSize, lineHeight, lineClamp, display } = titleStyle(length);

    expect(display).toBe('block');
    expect(fontSize * lineHeight * lineClamp).toBeLessThanOrEqual(TITLE_MAX_HEIGHT);
  });
});
