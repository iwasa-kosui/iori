import { useEffect } from 'hono/jsx';

import type { BlueskyReportDialog } from '../hooks/useBlueskyAuthorModeration.ts';
import { ReportModal } from './ReportModal.tsx';
import { showToast } from './toast.ts';

export const BlueskyReportPostModal = (
  { reportDialog, notice }: Readonly<{ reportDialog: BlueskyReportDialog; notice?: string }>,
) => {
  useEffect(() => {
    if (reportDialog.isReported) showToast('通報しました');
  }, [reportDialog.isReported]);
  useEffect(() => {
    if (notice !== undefined) showToast(notice);
  }, [notice]);

  return (
    <ReportModal
      targetLabel={reportDialog.target === null ? '' : `@${reportDialog.target.authorHandle} の投稿`}
      isOpen={reportDialog.target !== null}
      isSubmitting={reportDialog.isReporting}
      {...(reportDialog.error === undefined ? {} : { error: reportDialog.error })}
      onSubmit={reportDialog.submit}
      onClose={reportDialog.close}
    />
  );
};
