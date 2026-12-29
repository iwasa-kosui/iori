import { detailHref } from '../api/status.ts';
import { normalizeSummaryMarkdown, splitSummaryCitations, type SummaryCitation } from '../api/summary.ts';

type Props = Readonly<{
  summary: string;
  citations: readonly SummaryCitation[];
}>;

export const SummaryText = ({ summary, citations }: Props) => (
  <p class='whitespace-pre-wrap break-words text-ink'>
    {splitSummaryCitations(normalizeSummaryMarkdown(summary), citations).map((segment) => {
      if (segment.type === 'text') return segment.text;
      return <a href={detailHref(segment.status)} class='text-accent hover:underline'>{segment.n}</a>;
    })}
  </p>
);
