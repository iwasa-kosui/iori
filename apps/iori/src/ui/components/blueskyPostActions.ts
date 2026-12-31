import type { IoriBlueskyTimelineItemBody } from '../../adaptor/routes/workerIoriBlueskyRouter.ts';

export type BlueskyPostActions = Readonly<{
  onReply: (item: IoriBlueskyTimelineItemBody) => void;
  onLike: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoLike: (item: IoriBlueskyTimelineItemBody) => void;
  onRepost: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoRepost: (item: IoriBlueskyTimelineItemBody) => void;
  onQuote?: (item: IoriBlueskyTimelineItemBody) => void;
  onBookmark?: (item: IoriBlueskyTimelineItemBody) => void;
  onUndoBookmark?: (item: IoriBlueskyTimelineItemBody) => void;
  onMuteThread?: (item: IoriBlueskyTimelineItemBody) => void;
  onUnmuteThread?: (item: IoriBlueskyTimelineItemBody) => void;
  onMuteAuthor?: (item: IoriBlueskyTimelineItemBody) => void;
  onBlockAuthor?: (item: IoriBlueskyTimelineItemBody) => void;
  onReportPost?: (item: IoriBlueskyTimelineItemBody) => void;
  onDeletePost?: (item: IoriBlueskyTimelineItemBody) => void;
}>;

export const blueskyItemActionProps = (actions: BlueskyPostActions | undefined) =>
  actions === undefined ? {} : {
    onReply: actions.onReply,
    onLike: actions.onLike,
    onUndoLike: actions.onUndoLike,
    onRepost: actions.onRepost,
    onUndoRepost: actions.onUndoRepost,
    ...(actions.onQuote === undefined ? {} : { onQuote: actions.onQuote }),
    ...(actions.onBookmark === undefined ? {} : { onBookmark: actions.onBookmark }),
    ...(actions.onUndoBookmark === undefined ? {} : { onUndoBookmark: actions.onUndoBookmark }),
    ...(actions.onMuteThread === undefined ? {} : { onMuteThread: actions.onMuteThread }),
    ...(actions.onUnmuteThread === undefined ? {} : { onUnmuteThread: actions.onUnmuteThread }),
    ...(actions.onMuteAuthor === undefined ? {} : { onMuteAuthor: actions.onMuteAuthor }),
    ...(actions.onBlockAuthor === undefined ? {} : { onBlockAuthor: actions.onBlockAuthor }),
    ...(actions.onReportPost === undefined ? {} : { onReportPost: actions.onReportPost }),
    ...(actions.onDeletePost === undefined ? {} : { onDeletePost: actions.onDeletePost }),
  };
