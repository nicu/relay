import type { Topic } from '../../shared/data/topics';

/** How often, at most, windows hear of changes while they keep coming. */
export const ANNOUNCE_EVERY = 200;

/**
 * Coalesces change announcements: the first goes out at once (a write shows
 * straight away), then whatever changes within `every` ms goes out together
 * at its end. Each announcement makes every window re-read what it shows, so
 * a sync storing issue after issue would otherwise keep them re-reading.
 */
export function coalesceTopics<T extends string = Topic>(
  send: (topics: T[]) => void,
  every = ANNOUNCE_EVERY,
) {
  let pending = new Set<T>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (pending.size === 0) {
      timer = null;
      return;
    }
    const topics = [...pending];
    pending = new Set();
    send(topics);
    timer = setTimeout(flush, every);
  };
  return (topics: readonly T[]) => {
    if (timer) {
      for (const topic of topics) pending.add(topic);
      return;
    }
    send([...topics]);
    timer = setTimeout(flush, every);
  };
}

/**
 * Collects topics and announces them `size` at a time, and the rest on
 * `flush`: a run reading issue after issue (Fetch Everything's links)
 * changes them in batches, as its bulk details do.
 */
export function batchTopics(announce: (topics: Topic[]) => void, size: number) {
  let pending: Topic[] = [];
  const flush = () => {
    if (pending.length === 0) return;
    const topics = pending;
    pending = [];
    announce(topics);
  };
  return {
    add(topic: Topic) {
      pending.push(topic);
      if (pending.length >= size) flush();
    },
    flush,
  };
}
