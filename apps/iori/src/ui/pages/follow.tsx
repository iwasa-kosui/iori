import { useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import { follow, isMastodonApiError, isNotFoundError, lookupAccount, searchAccount } from '../api/mastodonClient.ts';
import { Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { cardClass, inputClass, labelClass, primaryButtonClass } from '../components/styles.ts';
import { parseFollowTarget } from './followTarget.ts';

const FollowPage = () => {
  const params = new URLSearchParams(window.location.search);
  const initialUri = params.get('uri') ?? '';

  const [handle, setHandle] = useState(initialUri);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setError('');
    setSuccess(false);
    setIsSubmitting(true);

    try {
      const target = parseFollowTarget(handle, window.location.host);
      if (target.type === 'unsupported') {
        setError('ハンドル（@user@example.com の形式）か https の URL を入力してください');
        return;
      }
      const account = target.type === 'local'
        ? await lookupAccount(target.username).catch((error: unknown) => {
          if (isNotFoundError(error)) return undefined;
          throw error;
        })
        : await searchAccount(target.query);
      if (account === undefined) {
        setError('アカウントが見つかりません');
        return;
      }
      await follow(account.id);
      setSuccess(true);
    } catch (error) {
      setError(
        isMastodonApiError(error) ? error.message : '通信に失敗しました。もう一度お試しください',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (success) {
    return (
      <section>
        <PageHeader title='フォロー' />
        <div class={`${cardClass} space-y-4 p-4`}>
          <Notice tone='success'>フォローをリクエストしました</Notice>
          <a href='/' class={`${primaryButtonClass} w-full`}>ホームに戻る</a>
        </div>
      </section>
    );
  }

  return (
    <section>
      <PageHeader title='フォロー' />

      <form onSubmit={handleSubmit} class={`${cardClass} space-y-4 p-4`}>
        {error && <Notice tone='error'>{error}</Notice>}
        <div>
          <label for='follow-handle' class={labelClass}>ハンドル</label>
          <input
            id='follow-handle'
            type='text'
            value={handle}
            onInput={(e) => setHandle((e.target as HTMLInputElement).value)}
            placeholder='@user@example.com'
            required
            class={inputClass}
          />
        </div>
        <button type='submit' disabled={isSubmitting} class={`${primaryButtonClass} w-full`}>
          {isSubmitting ? '送信中...' : 'フォロー'}
        </button>
      </form>
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<FollowPage />, root);
}
