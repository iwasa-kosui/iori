import { useEffect, useState } from 'hono/jsx';

import { Instant } from '../../domain/instant/instant.ts';

const shown = new Set<() => void>();

/** 行を描き直さずに、表示中の「3分前」を今の時刻に合わせる */
export const refreshRelativeTimes = (): void => shown.forEach((refresh) => refresh());

export const RelativeTime = ({ at }: Readonly<{ at: Instant }>) => {
  const text = Instant.formatRelative(at);
  const [, setText] = useState(text);

  useEffect(() => {
    const refresh = () => setText(Instant.formatRelative(at));
    shown.add(refresh);
    return () => {
      shown.delete(refresh);
    };
  }, [at]);

  return <time dateTime={new Date(at).toISOString()}>{text}</time>;
};
