import type { BlueskyStatus } from '../api/mastodonClient.ts';
import { blueskyStatusNotices, type BlueskyStatusPage } from './blueskyStatusNotices.ts';
import { linkClass, textButtonClass } from './styles.ts';

type Props = Readonly<{
  status: BlueskyStatus | undefined;
  page: BlueskyStatusPage;
  clientLoadFailed: boolean;
  now?: number;
}>;

export const BlueskyStatusNotice = ({ status, page, clientLoadFailed, now = Date.now() }: Props) => {
  const notices = blueskyStatusNotices({ status, page, clientLoadFailed, now });
  if (notices.length === 0) return null;
  return (
    <div class='space-y-3'>
      {notices.map((notice) => (
        <div key={notice.title} role='status' class='text-sm'>
          <p class='font-medium text-danger'>{notice.title}</p>
          <p class='mt-1 text-muted'>{notice.detail}</p>
          {notice.action !== undefined && (
            <button
              type='button'
              onClick={() => window.location.reload()}
              class={`${textButtonClass} ${linkClass}`}
            >
              {notice.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
