/** 起点の項目から上下に何件を描画するか。起点は、読んでいる位置の項目 */
export type TimelineWindow =
  | Readonly<{ kind: 'all' }>
  | Readonly<{ kind: 'partial'; originKey: string; above: number; below: number }>;

export type WindowRange = Readonly<{ from: number; to: number }>;

const FIRST_ABOVE = 5;
const FIRST_BELOW = 15;
const STEP = 10;
/** 短い投稿1件の高さより少し小さい値。これで割った件数があれば、画面が埋まる */
const SHORTEST_ITEM_HEIGHT_PX = 90;
export const ASSUMED_ITEM_HEIGHT_PX = 200;

const ALL: TimelineWindow = { kind: 'all' };

const rangeOf = (window: TimelineWindow, keys: readonly string[]): WindowRange => {
  const whole = { from: 0, to: keys.length };
  if (window.kind === 'all') return whole;
  const origin = keys.indexOf(window.originKey);
  if (origin < 0) return whole;
  return { from: Math.max(0, origin - window.above), to: Math.min(keys.length, origin + window.below) };
};

const settled = (window: TimelineWindow, keys: readonly string[]): TimelineWindow => {
  const { from, to } = rangeOf(window, keys);
  return from === 0 && to === keys.length ? ALL : window;
};

export const TimelineWindow = {
  all: ALL,
  around: (
    keys: readonly string[],
    anchorKey: string | undefined,
    viewportHeight = Number.POSITIVE_INFINITY,
  ): TimelineWindow => {
    const isReading = anchorKey !== undefined && keys.includes(anchorKey);
    const originKey = isReading ? anchorKey : keys[0];
    if (originKey === undefined) return ALL;
    // 先頭で読んでいるときは、後から届いた新着も描画する
    const below = Math.min(FIRST_BELOW, Math.ceil(viewportHeight / SHORTEST_ITEM_HEIGHT_PX));
    const above = isReading ? FIRST_ABOVE : Number.POSITIVE_INFINITY;
    return settled({ kind: 'partial', originKey, above, below }, keys);
  },
  widen: (window: TimelineWindow, keys: readonly string[]): TimelineWindow =>
    window.kind === 'all'
      ? window
      : settled({ ...window, above: window.above + STEP, below: window.below + STEP }, keys),
  rangeOf,
} as const;

export const spacerHeight = (keys: readonly string[], heights: ReadonlyMap<string, number>): number =>
  keys.reduce((sum, key) => sum + (heights.get(key) ?? ASSUMED_ITEM_HEIGHT_PX), 0);
