import { describe, expect, it } from 'vitest';

import { nextTabByKey, searchWithTab, tabOfSearch } from './tabKeys.ts';

const ids = ['a', 'b', 'c'] as const;

describe('nextTabByKey', () => {
  it.each(
    [
      ['a', 'ArrowRight', 'b'],
      ['c', 'ArrowRight', 'a'],
      ['a', 'ArrowLeft', 'c'],
      ['b', 'Home', 'a'],
      ['b', 'End', 'c'],
      ['b', 'Enter', undefined],
    ] as const,
  )('%s で %s を押すと %s に移る', (current, key, expected) => {
    expect(nextTabByKey(ids, current, key)).toBe(expected);
  });
});

describe('tabOfSearch', () => {
  it('知らない値と指定なしは先頭のタブにする', () => {
    expect(tabOfSearch(ids, '')).toBe('a');
    expect(tabOfSearch(ids, '?tab=z')).toBe('a');
    expect(tabOfSearch(ids, '?tab=c')).toBe('c');
  });
});

describe('searchWithTab', () => {
  it('先頭のタブでは指定を消し、他のクエリは残す', () => {
    expect(searchWithTab('?tab=b&q=1', 'a', 'a')).toBe('?q=1');
    expect(searchWithTab('', 'a', 'c')).toBe('?tab=c');
  });
});
