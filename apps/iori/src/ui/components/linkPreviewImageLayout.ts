/** 横長で表示するときの枠の縦横比。OG 画像で広く使われる 1200×630 に合わせる */
const WIDE_ASPECT_RATIO = 1200 / 630;

/** wide はカードの上に横長で、compact は左に正方形で画像を置く */
export type LinkPreviewImageLayout = 'wide' | 'compact';

/**
 * 画像の縦横比から、切り落とす面積が小さいほうの置き方を選ぶ。
 * 寸法を読めない画像は、OG 画像に多い横長とみなす。
 */
export const linkPreviewImageLayoutOf = (
  { width, height }: Readonly<{ width: number; height: number }>,
): LinkPreviewImageLayout => {
  if (width <= 0 || height <= 0) return 'wide';
  // 正方形と横長の枠で切り落とす割合が等しくなるのは、縦横比が両者の相乗平均のとき
  return width / height >= Math.sqrt(WIDE_ASPECT_RATIO) ? 'wide' : 'compact';
};
