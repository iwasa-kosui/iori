type Failure = Readonly<{ status: number; message: string }>;

type Rule = Readonly<{ status: number; pattern: RegExp; reason: (match: RegExpExecArray) => string }>;

const rule = (status: number, pattern: RegExp, reason: string | Rule['reason']): Rule => ({
  status,
  pattern,
  reason: typeof reason === 'string' ? () => reason : reason,
});

const ARTICLE_STATUS_CHANGED = '記事の公開状態が変わっています。ページを読み込み直してください';

const RULES: readonly Rule[] = [
  rule(422, /Private and direct statuses cannot be reblogged/, '公開範囲が限定された投稿はリポストできません'),
  rule(422, /The poll has already ended/, 'アンケートは締め切られています'),
  rule(422, /You have already voted/, 'すでに投票しています'),
  rule(422, /Choices are invalid/, '選択肢が正しくありません'),
  rule(422, /The author of this poll is blocked/, 'ブロックしているアカウントのアンケートには投票できません'),
  rule(422, /Text can't be blank/, '本文を入力してください'),
  rule(422, /Text character limit of (\d+) exceeded/, ([, limit]) => `本文と注意書きは合わせて${limit}文字までです`),
  rule(422, /Too many media attachments \(limit: (\d+)\)/, ([, limit]) => `画像は${limit}枚までです`),
  rule(422, /Media attachment is not found/, '添付した画像が見つかりません。画像を添付し直してください'),
  rule(422, /Direct statuses must mention/, 'ダイレクトメッセージには宛先のメンションが必要です'),
  rule(422, /The description must be at most (\d+) characters/, ([, limit]) => `画像の説明は${limit}文字までです`),
  rule(422, /cannot target your own account/, '自分のアカウントには実行できません'),
  rule(422, /^Actor not found$/, 'このアカウントでは実行できません'),
  rule(422, /^Validation failed: emoji$/, 'この絵文字は使用できません'),
  rule(409, /^An article already exists/, 'この投稿の記事はすでに作成されています'),
  rule(409, /is built from a post and its body cannot be edited/, '投稿から作成した記事の本文は編集できません'),
  rule(409, /but expected one of/, ARTICLE_STATUS_CHANGED),
  rule(400, /but expected one of/, ARTICLE_STATUS_CHANGED),
  rule(400, /has no body and cannot be published/, '本文がない記事は公開できません'),
  rule(400, /ArticleRootNotPublicError/, '記事を作成できるのは、公開範囲が「公開」の投稿だけです'),
  rule(400, /^Validation failed: .*rootPostId/, '投稿IDの形式が正しくありません'),
  rule(400, /^Validation failed: .*title/, 'タイトルは1文字以上200文字以内で入力してください'),
  rule(400, /^Validation failed: .*markdown/, '本文は1文字以上10万文字以内で入力してください'),
  rule(409, /^Bluesky timeline is disabled$/, 'Bluesky 連携が無効です'),
  rule(403, /to create an article for this post/, '記事を作成できるのは自分の投稿だけです'),
  rule(403, /this article/, '自分の記事だけ操作できます'),
  rule(403, /(?:)/, 'この操作は許可されていません'),
  rule(401, /(?:)/, 'ログインし直してください'),
  rule(404, /(?:)/, '対象が削除されたか、表示できなくなっています'),
];

export const failureReasonOf = ({ status, message }: Failure): string | undefined => {
  for (const { status: expected, pattern, reason } of RULES) {
    const match = status === expected ? pattern.exec(message) : null;
    if (match !== null) return reason(match);
  }
  return undefined;
};

export const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;
