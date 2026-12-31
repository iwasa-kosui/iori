type PostedDraft = Readonly<{ draftName: string; content: string }>;
type Listener = (posted: PostedDraft) => void;

const listeners = new Set<Listener>();

export const onPostedDraft = (listener: Listener): () => void => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const announcePostedDraft = (posted: PostedDraft): void => listeners.forEach((listener) => listener(posted));
