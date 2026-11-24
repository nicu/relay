// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { topics, type Topic } from '../../../shared/data/topics';
import { createSyncStateRepository } from '../../db/sync-state';
import { testDatabase } from '../../../test/db';
import {
  DEPENDENCIES,
  dependentsOf,
  type DependsOnContext,
} from '../depends-on';
import { SyncEngine } from '../engine';

// One table says what depends on what (sync/depends-on.ts): windows and
// main-side listeners hear the same announcement from it.

const context = (
  read: Partial<Omit<DependsOnContext, 'issues'>> = {},
): DependsOnContext => ({
  issues: { listsHolding: () => [] },
  detailTopics: new Set(),
  epicTopics: new Set(),
  projectTopics: new Set(),
  releaseTopics: new Set(),
  ...read,
});

function setup(read?: Partial<Omit<DependsOnContext, 'issues'>>) {
  const announced: Topic[][] = [];
  const sync = new SyncEngine(
    createSyncStateRepository(testDatabase()),
    () => false,
    {
      online: () => true,
      announceChanged: (changed) => announced.push(changed),
      announceStatus: () => undefined,
    },
  );
  sync.declareDependencies(context(read));
  return { sync, announced };
}

const assigned = topics.list('assigned');
const inbox = topics.inbox();

describe('topics that depend on others', () => {
  it('names each dependency once', () => {
    const names = DEPENDENCIES.map((one) => one.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('announces My work with everything computed from it, in the table’s order', () => {
    expect(dependentsOf(assigned, context())).toEqual([
      topics.search(),
      topics.list('triage'),
      topics.list('epics'),
      inbox,
      topics.standup(),
      topics.handover(),
      topics.settings(),
    ]);
  });

  it('takes a dependency one pass, never further', () => {
    // The inbox follows My work; what follows the inbox (activity) doesn't.
    expect(dependentsOf(assigned, context())).not.toContain(topics.activity());
    expect(dependentsOf(inbox, context())).toContain(topics.activity());
    expect(dependentsOf(topics.activity(), context())).toEqual([
      topics.drafts(),
      topics.standup(),
    ]);
  });

  it('gives the burn-up its list’s status history', () => {
    expect(dependentsOf(topics.list('epic:NW-1'), context())).toContain(
      topics.statusHistory('epic:NW-1'),
    );
    expect(dependentsOf(assigned, context())).not.toContain(
      topics.statusHistory('assigned'),
    );
  });

  it('main-side listeners hear what windows are told', () => {
    const { sync, announced } = setup({
      detailTopics: new Set([topics.issue('NW-2')]),
    });
    const heard = vi.fn();
    sync.onChanged(heard);
    sync.changed([assigned]);
    expect(heard).toHaveBeenCalledWith(announced[0]);
    expect(announced[0]).toEqual([
      assigned,
      ...dependentsOf(
        assigned,
        context({ detailTopics: new Set([topics.issue('NW-2')]) }),
      ),
    ]);
    expect(announced[0]).toContain(topics.issue('NW-2'));
  });

  it('a listener on one topic hears it when what it depends on changes', () => {
    const { sync } = setup();
    const onInbox = vi.fn();
    sync.onTopic(inbox, onInbox);
    sync.changed([assigned]);
    sync.changed([topics.worklogs('2026-11-16')]);
    sync.changed([topics.rules()]);
    expect(onInbox).toHaveBeenCalledTimes(3);
    sync.changed([topics.settings()]);
    sync.changed([topics.list('involved')]);
    expect(onInbox).toHaveBeenCalledTimes(3);
    sync.changed([inbox]);
    expect(onInbox).toHaveBeenCalledTimes(4);
  });

  it('a listener can stop listening', () => {
    const { sync } = setup();
    const onRules = vi.fn();
    const stop = sync.onTopic(topics.rules(), onRules);
    sync.changed([topics.rules()]);
    stop();
    sync.changed([topics.rules()]);
    expect(onRules).toHaveBeenCalledTimes(1);
  });
});
