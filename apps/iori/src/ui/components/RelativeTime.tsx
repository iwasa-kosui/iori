import { useEffect, useState } from 'hono/jsx';

import { Instant } from '../../domain/instant/instant.ts';

const shown = new Set<() => void>();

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
