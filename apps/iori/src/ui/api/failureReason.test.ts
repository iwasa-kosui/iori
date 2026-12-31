import { describe, expect, it } from 'vitest';

import {
  ArticleAlreadyExistsError,
  ArticleBodyMissingError,
  ArticleInvalidStatusError,
  ArticleNotEditableError,
  ArticleNotFoundError,
} from '../../domain/article/article.ts';
import { ArticleId } from '../../domain/article/articleId.ts';
import { InvalidMediaDescriptionError } from '../../domain/mediaUpload/mediaUpload.ts';
import { PostId } from '../../domain/post/postId.ts';
import { failureMessage } from './mastodonClient.ts';

const articleId = ArticleId.generate();
const postId = PostId.generate();
const apiError = (status: number, message: string) => Object.assign(new Error(message), { status });
const invalid = (message: string) => `Validation failed: ${message}`;

describe('failureMessage', () => {
  it.each([
    [409, ArticleAlreadyExistsError.create(postId).message, 'この投稿の記事はすでに作成されています'],
    [409, ArticleNotEditableError.create(articleId).message, '投稿から作成した記事の本文は編集できません'],
    [
      409,
      ArticleInvalidStatusError.create(articleId, 'published', ['draft']).message,
      '記事の公開状態が変わっています。ページを読み込み直してください',
    ],
    [
      400,
      ArticleInvalidStatusError.create(articleId, 'published', ['draft']).message,
      '記事の公開状態が変わっています。ページを読み込み直してください',
    ],
    [400, ArticleBodyMissingError.create(articleId).message, '本文がない記事は公開できません'],
    [
      400,
      'Failed to create article: {"type":"ArticleRootNotPublicError","message":"An article can only be created"}',
      '記事を作成できるのは、公開範囲が「公開」の投稿だけです',
    ],
    [400, invalid('rootPostId'), '投稿IDの形式が正しくありません'],
    [400, invalid('title'), 'タイトルは1文字以上200文字以内で入力してください'],
    [400, invalid('markdown'), '本文は1文字以上10万文字以内で入力してください'],
    [
      403,
      'You are not authorized to create an article for this post.',
      '記事を作成できるのは自分の投稿だけです',
    ],
    [403, 'You are not authorized to publish this article.', '自分の記事だけ操作できます'],
    [404, ArticleNotFoundError.create(articleId).message, '対象が削除されたか、表示できなくなっています'],
    [
      422,
      invalid('Private and direct statuses cannot be reblogged'),
      '公開範囲が限定された投稿はリポストできません',
    ],
    [422, invalid('The poll has already ended'), 'アンケートは締め切られています'],
    [422, invalid('You have already voted on this poll'), 'すでに投票しています'],
    [422, invalid('Choices are invalid'), '選択肢が正しくありません'],
    [
      422,
      invalid('The author of this poll is blocked'),
      'ブロックしているアカウントのアンケートには投票できません',
    ],
    [422, invalid('Text can\'t be blank'), '本文を入力してください'],
    [422, invalid('Text character limit of 10000 exceeded'), '本文と注意書きは合わせて10000文字までです'],
    [422, invalid('Too many media attachments (limit: 4)'), '画像は4枚までです'],
    [
      422,
      invalid('Media attachment is not found'),
      '添付した画像が見つかりません。画像を添付し直してください',
    ],
    [
      422,
      invalid('Direct statuses must mention at least one account'),
      'ダイレクトメッセージには宛先のメンションが必要です',
    ],
    [422, invalid(InvalidMediaDescriptionError.create().message), '画像の説明は1500文字までです'],
    [
      422,
      invalid('The action cannot target your own account'),
      '自分のアカウントには実行できません',
    ],
    [422, 'Actor not found', 'このアカウントでは実行できません'],
    [422, invalid('emoji'), 'この絵文字は使用できません'],
    [409, 'Bluesky timeline is disabled', 'Bluesky 連携が無効です'],
    [401, 'The access token is invalid', 'ログインし直してください'],
    [403, 'Forbidden', 'この操作は許可されていません'],
    [404, 'Record not found', '対象が削除されたか、表示できなくなっています'],
    [422, 'Bluesky だけの投稿は公開でしか送れません', 'Bluesky だけの投稿は公開でしか送れません'],
  ])('%i「%s」は、理由を日本語で示し、再試行を勧めない', (status, message, reason) => {
    expect(failureMessage('操作', apiError(status, message))).toBe(`操作に失敗しました: ${reason}`);
  });

  it.each([
    ['429', apiError(429, 'Bluesky rate limited')],
    ['500', apiError(500, 'Internal server error')],
    ['502', apiError(502, 'The remote server could not be reached')],
    ['通信エラー', new TypeError('Failed to fetch')],
  ])('%s は再試行を勧める', (_name, error) => {
    expect(failureMessage('操作', error)).toBe('操作に失敗しました。もう一度お試しください。');
  });

  it('理由の分からない 4xx では、再試行を勧めない', () => {
    expect(failureMessage('フォロー', apiError(422, invalid('The account could not be followed')))).toBe(
      'フォローに失敗しました。',
    );
  });
});
