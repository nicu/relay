// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Topic } from '../../../shared/data/topics';
import { createLoadMeter } from '../load';

const t = (name: string) => name as Topic;
const calm = { max: 3, p99: 1.5, busy: 20 };

describe('createLoadMeter', () => {
  it('says nothing when nothing changed, even with reads', () => {
    const meter = createLoadMeter();
    meter.read('issueList', 2);
    expect(meter.report(2, calm)).toBeNull();
  });

  it('reports changes, broadcasts, reads, stores and stalls, then starts again', () => {
    const meter = createLoadMeter();
    meter.committed([t('issue:A-1'), t('inbox')]);
    meter.committed([t('issue:A-2')]);
    meter.announced([t('issue:A-1'), t('issue:A-2'), t('inbox')]);
    meter.read('issueList', 4);
    meter.read('issueList', 6);
    meter.read('inbox', 1);
    meter.read('projectPage', 40, 'worker');
    meter.store('tabs');
    meter.store('tabs');
    meter.listened(30);
    meter.listened(4);
    expect(meter.report(2, { max: 120, p99: 40, busy: 300 })).toBe(
      '[load] 2s: 2 changes (3 topics) → 1 broadcasts (3 topics)' +
        ' → 3 reads, 11 ms on main' +
        ' (issueList 2× 10 ms, max 6.0 ms; inbox 1× 1.0 ms, max 1.0 ms)' +
        ' + 1 reads, 40 ms in the worker (projectPage 1× 40 ms, max 40 ms)' +
        ' | listeners 34 ms' +
        ' | stores: tabs 2×' +
        ' | main busy 300 ms (other: Jira parsing, mapping, writes ~255 ms)' +
        ' | stalled up to 120 ms, p99 40 ms',
    );
    expect(meter.report(2, calm)).toBeNull();
  });

  it('names other work on main, as rules runs, and takes it off the rest', () => {
    const meter = createLoadMeter();
    meter.worked('rules after sync', 900);
    meter.worked('rules after sync', 100);
    meter.worked('rules recheck', 40);
    expect(meter.report(2, { max: 950, p99: 900, busy: 1100 })).toBe(
      '[load] 2s: 0 changes (0 topics) → 0 broadcasts (0 topics)' +
        ' → 0 reads, 0.0 ms on main' +
        ' | listeners 0.0 ms' +
        ' | rules after sync 2× 1000 ms, max 900 ms; rules recheck 1× 40 ms, max 40 ms' +
        ' | main busy 1100 ms (other: Jira parsing, mapping, writes ~60 ms)' +
        ' | stalled up to 950 ms, p99 900 ms',
    );
  });
});
