import { useEffect, useState } from 'hono/jsx';
import { render } from 'hono/jsx/dom';

import { fetchPublicTimeline, isUnauthorizedError } from '../api/mastodonClient.ts';
import { addRelay, fetchRelays, type Relay } from '../api/relays.ts';
import { clearAllCache } from '../api/responseCache.ts';
import { CloseButton } from '../components/CloseButton.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PostView } from '../components/PostView.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import {
  dialogClass,
  dialogOverlayClass,
  inputClass,
  labelClass,
  pageTitleClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../components/styles.ts';
import { usePublicTimeline } from '../hooks/usePublicTimeline.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';

const FederatedTimelinePage = () => {
  const { items, setFirstPage, updateItem } = usePublicTimeline('remote');
  const actions = useStatusListActions(updateItem);
  const reply = useReplyDialog();
  const [relays, setRelays] = useState<readonly Relay[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showRelayModal, setShowRelayModal] = useState(false);
  const [relayUri, setRelayUri] = useState('');
  const [relayError, setRelayError] = useState('');
  const [relaySuccess, setRelaySuccess] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const page = await fetchPublicTimeline('remote');
        setFirstPage(page);

        setRelays(await fetchRelays());
      } catch (fetchError) {
        if (isUnauthorizedError(fetchError)) {
          clearAllCache();
          window.location.href = '/sign-in';
          return;
        }
        // Network error
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();

    const handleHashChange = () => {
      if (window.location.hash === '#add-relay') {
        setShowRelayModal(true);
      } else {
        setShowRelayModal(false);
      }
    };
    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleRelaySubmit = async (e: Event) => {
    e.preventDefault();
    setRelayError('');
    setRelaySuccess(false);
    setIsSubscribing(true);

    const outcome = await addRelay(relayUri);
    if (outcome.ok) {
      setRelaySuccess(true);
      setRelayUri('');
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } else {
      setRelayError(outcome.message);
    }
    setIsSubscribing(false);
  };

  if (isLoading) {
    return (
      <section>
        <h1 class={pageTitleClass}>連合タイムライン</h1>
        <Loading />
      </section>
    );
  }

  const openRelayModal = () => {
    setShowRelayModal(true);
    window.location.hash = 'add-relay';
  };
  const closeRelayModal = () => {
    setShowRelayModal(false);
    window.location.hash = '';
  };

  return (
    <section>
      <FediverseReplyModal dialog={reply} />
      <div class='flex items-center justify-between gap-3 border-b border-line'>
        <h1 class='py-2 text-xl font-bold text-ink'>連合タイムライン</h1>
        <div class='flex flex-shrink-0 items-center gap-4'>
          <a href='/' class={textButtonClass}>ホーム</a>
          <button type='button' onClick={openRelayModal} class={secondaryButtonClass}>リレーを追加</button>
        </div>
      </div>

      {relays.length > 0 && (
        <ul aria-label='接続中のリレー' class='flex flex-wrap gap-x-4 border-b border-line py-3 text-xs text-muted'>
          {relays.map((relay) => (
            <li key={relay.relayId}>
              {new URL(relay.actorUri).host}（{relay.status === 'accepted' ? '接続済み' : '承認待ち'}）
            </li>
          ))}
        </ul>
      )}

      {items.length > 0
        ? (
          items.map((status) => (
            <PostView
              key={status.id}
              status={status}
              isLoggedIn
              {...statusActionProps(actions, status)}
              onReply={reply.openReplyDialog}
            />
          ))
        )
        : <EmptyText>リレーから届いた投稿はまだありません</EmptyText>}

      {showRelayModal && (
        <div class={dialogOverlayClass} onClick={closeRelayModal}>
          <div class={dialogClass} onClick={(e) => e.stopPropagation()}>
            <div class='mb-3 flex items-center justify-between'>
              <h2 class='text-lg font-bold text-ink'>リレーを追加</h2>
              <CloseButton onClick={closeRelayModal} />
            </div>

            <form onSubmit={handleRelaySubmit} class='space-y-4'>
              <div>
                <label for='federated-relay-uri' class={labelClass}>リレーの Actor URI</label>
                <input
                  id='federated-relay-uri'
                  type='url'
                  value={relayUri}
                  onInput={(e) => setRelayUri((e.target as HTMLInputElement).value)}
                  placeholder='https://relay.example.com/actor'
                  required
                  class={inputClass}
                />
              </div>

              {relayError && <Notice tone='error'>{relayError}</Notice>}
              {relaySuccess && <Notice tone='success'>購読の申請を送りました。リレーの承認を待っています。</Notice>}

              <div class='flex justify-end gap-3'>
                <button type='button' onClick={closeRelayModal} class={textButtonClass}>キャンセル</button>
                <button type='submit' disabled={isSubscribing} class={primaryButtonClass}>
                  {isSubscribing ? '追加中...' : '追加'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

if (globalThis.window) {
  const root = document.getElementById('root')!;
  render(<FederatedTimelinePage />, root);
}
