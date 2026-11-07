// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Topic } from '../../../shared/data/topics';
import { batchTopics, coalesceTopics } from '../announce';

const t = (name: string) => name as Topic;

describe('coalesceTopics', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('announces a lone change at once', () => {
    const sent: Topic[][] = [];
    const announce = coalesceTopics((topics) => sent.push(topics), 200);
    announce([t('issue:A-1')]);
    expect(sent).toEqual([['issue:A-1']]);
  });

  it('gathers a burst of changes into one announcement per interval', () => {
    const sent: Topic[][] = [];
    const announce = coalesceTopics((topics) => sent.push(topics), 200);
    announce([t('issue:A-1')]);
    for (let i = 2; i <= 50; i++) announce([t(`issue:A-${i % 3}`), t('inbox')]);
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(sent).toHaveLength(2);
    expect([...sent[1]].sort()).toEqual([
      'inbox',
      'issue:A-0',
      'issue:A-1',
      'issue:A-2',
    ]);
  });

  it('announces at once again after a quiet interval', () => {
    const sent: Topic[][] = [];
    const announce = coalesceTopics((topics) => sent.push(topics), 200);
    announce([t('a')]);
    vi.advanceTimersByTime(200);
    announce([t('b')]);
    expect(sent).toEqual([['a'], ['b']]);
  });
});

describe('batchTopics', () => {
  it('announces every `size` topics, and the rest on flush', () => {
    const sent: Topic[][] = [];
    const batch = batchTopics((topics) => sent.push(topics), 2);
    batch.add(t('a'));
    expect(sent).toEqual([]);
    batch.add(t('b'));
    batch.add(t('c'));
    expect(sent).toEqual([['a', 'b']]);
    batch.flush();
    batch.flush();
    expect(sent).toEqual([['a', 'b'], ['c']]);
  });
});
