import { useEffect, useState } from 'hono/jsx';

import { isUnauthorizedError } from '../api/mastodonClient.ts';
import { addRelay, fetchRelays, type Relay } from '../api/relays.ts';
import { CloseButton } from '../components/CloseButton.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { FediverseReplyModal } from '../components/FediverseReplyModal.tsx';
import { NewItemsPill } from '../components/NewItemsPill.tsx';
import { EmptyText, Loading, Notice } from '../components/Notice.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { PostView } from '../components/PostView.tsx';
import { statusActionProps } from '../components/statusActionProps.ts';
import {
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../components/styles.ts';
import { scrollToTop } from '../hooks/scrollTop.ts';
import { usePublicTimeline } from '../hooks/usePublicTimeline.ts';
import { useReplyDialog } from '../hooks/useReplyDialog.ts';
import { useStatusListActions } from '../hooks/useStatusListActions.ts';
import { useListShortcuts } from '../keyboard/useListShortcuts.ts';
import { leaveForSignIn } from '../router/shownData.ts';
import { useDraftSending } from '../router/useDraftSending.ts';
import { useScreenState } from '../router/useScreenState.ts';
import { useSendFailure } from '../router/useSendFailure.ts';

export const FederatedTimelineScreen = () => {
  useListShortcuts('posts');
  const [isLoading, setIsLoading] = useState(true);
  const { items, newItems, isRestored, loadFirstPage } = usePublicTimeline(
    'remote',
    (isListRestored) => !isLoading || isListRestored,
  );
  const actions = useStatusListActions();
  const reply = useReplyDialog();
  const [relays, setRelays] = useScreenState<readonly Relay[]>('federated:relays', () => []);
  const [showRelayModal, setShowRelayModal] = useState(false);
  const [relayUri, setRelayUri] = useScreenState('federated:relayUri', () => '');
  const [relayError, setRelayError] = useState('');
  const [relaySuccess, setRelaySuccess] = useState(false);
  const reportFailure = useSendFailure();
  const subscription = useDraftSending('federated:relay', () => setRelayUri(''));
  const isSubscribing = subscription.isSending;
  const [willReload, setWillReload] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        await loadFirstPage();
        setRelays((await fetchRelays()).filter((relay) => relay.status !== 'unsubscribed'));
      } catch (fetchError) {
        if (isUnauthorizedError(fetchError)) {
          leaveForSignIn();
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

  useEffect(() => {
    if (!willReload) return;
    const timer = setTimeout(() => window.location.reload(), 2000);
    return () => clearTimeout(timer);
  }, [willReload]);

  const handleRelaySubmit = async (e: Event) => {
    e.preventDefault();
    if (!subscription.start()) return;
    setRelayError('');
    setRelaySuccess(false);

    const outcome = await addRelay(relayUri);
    if (outcome.ok) {
      setRelaySuccess(true);
      setWillReload(true);
    } else {
      reportFailure(outcome.message, setRelayError);
    }
    subscription.finish(outcome.ok ? { value: undefined } : undefined);
  };

  if (isLoading && !isRestored) {
    return (
      <section>
        <PageHeader title='連合タイムライン' />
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
      <NewItemsPill
        count={newItems.length}
        unit='投稿'
        authors={newItems.map((status) => status.account)}
        onShow={scrollToTop}
      />
      <FediverseReplyModal dialog={reply} />
      <PageHeader title='連合タイムライン'>
        <button type='button' onClick={openRelayModal} class={secondaryButtonClass}>リレーを追加</button>
      </PageHeader>

      {relays.length > 0 && (
        <ul aria-label='接続中のリレー' class='mb-3 flex flex-wrap gap-x-4 px-1 text-xs text-muted'>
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
              {...statusActionProps(actions)}
              onReply={reply.openReplyDialog}
            />
          ))
        )
        : <EmptyText>リレーから届いた投稿はまだありません</EmptyText>}

      {showRelayModal && (
        <Dialog
          labelledBy='relay-dialog-title'
          canClose={!isSubscribing}
          onClose={closeRelayModal}
          class='w-[calc(100%-32px)] max-w-[440px] overflow-y-auto rounded-dialog p-5'
        >
          <div class='mb-3 flex items-center justify-between'>
            <h2 id='relay-dialog-title' class='text-lg font-bold text-ink'>リレーを追加</h2>
            <CloseButton onClick={closeRelayModal} />
          </div>

          <form onSubmit={handleRelaySubmit} class='space-y-4'>
            <div>
              <label for='federated-relay-uri' class={labelClass}>リレーの Actor URI</label>
              <input
                id='federated-relay-uri'
                type='url'
                value={relayUri}
                readOnly={isSubscribing}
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
        </Dialog>
      )}
    </section>
  );
};
