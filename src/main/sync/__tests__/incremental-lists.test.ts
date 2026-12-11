// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { DEFAULT_PREFERENCES, SYNC_DAYS } from '../../../shared/settings';
import { fakeStores, issueHarness, refused } from './issue-data-harness';
import { EPIC, EPOS, listsJira, TASK } from './lists-jira';

// docs/plans/incremental-sync.md › phase 3: one search of what changed keeps
// My work, Triage and Epics as a read of each would.
const T = new Date(2026, 10, 22, 12).getTime();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LISTS = ['assigned', 'triage', 'epics'] as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: T });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(
  jira = listsJira(),
  preferences = DEFAULT_PREFERENCES,
  projects = ['NW', 'PA'],
) {
  jira.answers.projects = projects.map((key) => ({ key, name: key }));
  const stores = fakeStores({
    'app.preferences': preferences,
    'jira.projects': projects,
  });
  const harness = issueHarness({ jira, stores });
  const { data, settings } = harness;
  settings.set('jira.account', { id: 'me', name: 'Me' } as never);
  const refresh = (force = false) =>
    Promise.all(
      LISTS.map((list) => data.sync.refresh(topics.list(list), { force })),
    );
  return {
    ...harness,
    jira,
    refresh,
    /** The three lists synced, `minutes` from now. */
    async sync(minutes = 0, force = false) {
      vi.setSystemTime(Date.now() + minutes * MINUTE);
      await refresh(force);
    },
    /** A list as its page shows it: the order, and what each row says. */
    shown: (list: (typeof LISTS)[number]) =>
      data.issues.listWithRaw(list).map(({ issue, raw }) => ({
        ...issue,
        copies: (
          raw as {
            fields: {
              issuelinks?: { inwardIssue: unknown }[];
              parent?: unknown;
            };
          }
        ).fields,
      })),
    of: (list: (typeof LISTS)[number]) =>
      data.issues.list(list).map((issue) => issue.key),
    row: (key: string) => data.issues.row(key),
  };
}

const changes = (jira: ReturnType<typeof listsJira>) =>
  jira.asked.filter(({ jql }) => /updated >= \d{13}/.test(jql));
const fulls = (jira: ReturnType<typeof listsJira>) =>
  jira.asked.filter(({ jql }) => !/updated >= \d{13}/.test(jql));

describe('one search for the three lists', () => {
  it('is all a sync between full passes asks', async () => {
    const { jira, sync } = setup();
    for (let i = 0; i < 250; i++) jira.add();
    await sync();
    // Past the overlap that still holds all 250.
    await sync(30);
    jira.searchIssues.mockClear();
    await sync(6);
    expect(jira.searchIssues).toHaveBeenCalledTimes(1);
  });

  it('writes no row when nothing changed', async () => {
    const { jira, sync, data } = setup();
    jira.add({ assignee: 'me' });
    jira.add();
    await sync();
    await sync(6);
    const replaced = vi.spyOn(data.issues, 'replaceList');
    const patched = vi.spyOn(data.issues, 'patch');
    await sync(6);
    await sync(6);
    expect(replaced).not.toHaveBeenCalled();
    expect(patched).not.toHaveBeenCalled();
  });

  it('is a full read of each on the hour', async () => {
    const { jira, sync } = setup();
    await sync();
    for (let at = 6; at <= 54; at += 6) await sync(6);
    expect(fulls(jira)).toHaveLength(3);
    await sync(6);
    expect(fulls(jira)).toHaveLength(6);
  });

  it('is a full read by hand', async () => {
    const { jira, sync } = setup();
    await sync();
    await sync(1, true);
    expect(fulls(jira)).toHaveLength(6);
    expect(changes(jira)).toHaveLength(0);
  });

  it('is a full read past three pages of changes', async () => {
    const { jira, sync, of } = setup();
    await sync();
    vi.setSystemTime(T + 5 * MINUTE);
    for (let i = 0; i < 320; i++) jira.add();
    await sync(1);
    expect(of('triage')).toHaveLength(320);
    expect(fulls(jira).length).toBeGreaterThan(3);
  });

  it('is full reads where the search is refused, and not asked again', async () => {
    const { jira, sync, data, of } = setup();
    await sync();
    jira.refuseChanged();
    jira.add();
    await sync(6);
    expect(of('triage')).toHaveLength(1);
    expect(data.syncState.get(topics.list('triage')).error).toBeNull();
    jira.searchIssues.mockClear();
    await sync(6);
    expect(
      jira.searchIssues.mock.calls.filter(([{ jql }]) =>
        /updated >= \d{13}/.test(jql),
      ),
    ).toEqual([]);
  });

  it('works for a list synced alone', async () => {
    const { jira, sync, data, of } = setup();
    await sync();
    jira.add({ assignee: 'me' });
    vi.setSystemTime(T + 6 * MINUTE);
    await data.sync.refresh(topics.list('assigned'));
    expect(of('assigned')).toHaveLength(1);
    expect(of('triage')).toEqual([]);
  });
});

describe('what changes a list’s meaning makes a full read', () => {
  it('a project that just appeared', async () => {
    const { jira, sync, stores, of } = setup(listsJira(), DEFAULT_PREFERENCES, [
      'NW',
    ]);
    // Older than any window of changes.
    jira.add({ project: 'PA', updated: T - DAY, created: T - DAY });
    await sync();
    expect(of('triage')).toEqual([]);
    stores.set('jira.projects', ['NW', 'PA']);
    await sync(6);
    expect(of('triage')).toHaveLength(1);
  });
});

describe('membership', () => {
  it('done work leaves My work as the sync window passes', async () => {
    const { jira, sync, of } = setup(listsJira());
    jira.add({
      assignee: 'me',
      status: '3',
      updated: T - SYNC_DAYS * DAY + 10 * MINUTE,
    });
    await sync();
    expect(of('assigned')).toHaveLength(1);
    await sync(6);
    await sync(6);
    expect(of('assigned')).toEqual([]);
  });

  it('unassigned outside the site’s projects leaves My work', async () => {
    const { jira, sync, of } = setup();
    const id = jira.add({ project: 'ZZ', assignee: 'me' });
    await sync();
    await sync(6);
    jira.edit(id, { assignee: 'ana' });
    await sync(6);
    expect(of('assigned')).toEqual([]);
  });

  it('an epic’s type is known by id, whatever its language', async () => {
    const { jira, sync, of } = setup();
    jira.add({ type: EPOS });
    await sync();
    await sync(6);
    const id = jira.add({ type: EPOS });
    await sync(6);
    expect(of('epics')).toContain(jira.made.get(id)?.key);
    expect(of('triage')).toEqual([]);
  });

  it('a move to another project takes the old key’s place', async () => {
    const { jira, sync, of } = setup();
    const id = jira.add({ assignee: 'me' });
    await sync();
    await sync(6);
    jira.edit(id, { project: 'PA', key: 'PA-900' });
    await sync(6);
    expect(of('assigned')).toEqual(['PA-900']);
  });

  it('a list keeps its cap', async () => {
    const { jira, sync, of } = setup();
    for (let i = 0; i < 205; i++) jira.add({ type: EPIC });
    await sync();
    await sync(30);
    const last = of('epics').at(-1);
    jira.add({ type: EPIC });
    await sync(6);
    expect(of('epics')).toHaveLength(200);
    // Oldest first: the newest is past the cap.
    expect(of('epics').at(-1)).toBe(last);
  });

  it('My work stays in the involved set', async () => {
    const { jira, sync, keys } = setup();
    await sync();
    const id = jira.add({ assignee: 'me' });
    await sync(6);
    expect(keys('involved')).toContain(jira.made.get(id)?.key);
  });
});

describe('copies inside other issues', () => {
  it('follow a blocker closing', async () => {
    const { jira, sync, data } = setup();
    const blocker = jira.add({ assignee: 'ana' });
    const blocked = jira.add({ assignee: 'me', links: [blocker] });
    await sync();
    await sync(30);
    const key = jira.made.get(blocked)!.key;
    expect(data.issues.byKeys([key]).get(key)?.blockedBy).toHaveLength(1);
    jira.edit(blocker, { status: '3' });
    await sync(6);
    expect(data.issues.byKeys([key]).get(key)?.blockedBy).toBeUndefined();
  });

  it('follow an epic renamed', async () => {
    const { jira, sync, data } = setup();
    const epic = jira.add({ type: EPIC });
    const child = jira.add({ assignee: 'me', parent: epic });
    await sync();
    await sync(30);
    jira.edit(epic, { summary: 'Renamed' });
    await sync(6);
    const key = jira.made.get(child)!.key;
    expect(data.issues.byKeys([key]).get(key)?.epic?.summary).toBe('Renamed');
  });
});

describe('what’s stored', () => {
  it('is never replaced by an older read', async () => {
    const { jira, sync, row, data } = setup();
    const id = jira.add({ assignee: 'me' });
    await sync();
    const key = jira.made.get(id)!.key;
    const stored = row(key)!;
    // Read on its own since: search still has the one before.
    data.issues.putRow({
      ...stored,
      summary: 'Newer',
      updated_at: T + 10 * MINUTE,
    });
    await sync(6);
    expect(row(key)?.summary).toBe('Newer');
  });

  it('gets pending changes back over what’s read', async () => {
    const { jira, sync, data } = setup();
    const id = jira.add({ assignee: 'me' });
    await sync();
    const put = vi.fn();
    data.issues.onSynced(put);
    jira.edit(id, { summary: 'From Jira' });
    await sync(6);
    expect(put.mock.calls.flat(2)).toContain(jira.made.get(id)?.key);
  });

  it('keeps an issue in a list by its pending changes, not Jira’s copy alone', async () => {
    const { jira, sync, data, of } = setup();
    const id = jira.add({ assignee: 'me' });
    await sync();
    const key = jira.made.get(id)!.key;
    expect(of('assigned')).toContain(key);
    // An assign to me waits for Jira: the outbox puts it back over each read.
    data.issues.onSynced((keys) => {
      const stored = data.issues.row(key);
      if (keys.includes(key) && stored)
        data.issues.putRow({ ...stored, assignee_id: 'me' });
    });
    // Meanwhile Jira gives it to Ana.
    jira.edit(id, { assignee: 'ana' });
    await sync(6);
    expect(of('assigned')).toContain(key);
  });

  it('an issue waiting to be created stays', async () => {
    const { jira, sync, data, row, of } = setup();
    const id = jira.add({ assignee: 'me' });
    await sync();
    const stored = row(jira.made.get(id)!.key)!;
    data.issues.putRow({ ...stored, key: 'NEW-local', id: 'NEW-local' });
    data.issues.joinList('assigned', 'NEW-local');
    jira.edit(id, { summary: 'Changed' });
    await sync(6);
    expect(of('assigned')).toContain('NEW-local');
  });

  it('the cursor stays after a failure', async () => {
    const { jira, sync, of } = setup();
    await sync();
    jira.add({ updated: T + MINUTE });
    const search = jira.answers.search;
    jira.answers.search = () => {
      throw refused(500, 'Down');
    };
    await sync(22);
    jira.answers.search = search;
    await sync(6);
    expect(of('triage')).toHaveLength(1);
  });

  it('nothing is written after a reset', async () => {
    const { jira, sync, data, of } = setup();
    await sync();
    jira.add();
    const search = jira.answers.search;
    jira.answers.search = (jql) => {
      const found = search(jql);
      data.sync.reset();
      return found;
    };
    await sync(6);
    expect(of('triage')).toEqual([]);
  });
});

describe('what a review of it found', () => {
  it('a richer row of the same update stands', async () => {
    const { jira, sync, data, row } = setup();
    const id = jira.add({ assignee: 'me' });
    await sync();
    const key = jira.made.get(id)!.key;
    const stored = row(key)!;
    const raw = JSON.parse(stored.raw);
    raw.fields.attachment = [{ id: '7' }];
    data.issues.putRow({ ...stored, raw: JSON.stringify(raw) });
    await sync(6);
    expect(row(key)?.raw).toContain('attachment');
  });

  it('and its copies still follow', async () => {
    const { jira, sync, data, row } = setup();
    const blocker = jira.add({ assignee: 'ana' });
    const blocked = jira.add({ assignee: 'me', links: [blocker] });
    await sync();
    // Both inside the overlap: the blocked one is read again unchanged.
    jira.edit(blocker, { status: '3' });
    await sync(6);
    const key = jira.made.get(blocked)!.key;
    expect(data.issues.byKeys([key]).get(key)?.blockedBy).toBeUndefined();
    expect(row(key)).toBeTruthy();
  });

  it('epic types forgotten by signing out are read again', async () => {
    const { jira, sync, db, of } = setup();
    jira.add({ type: EPOS });
    await sync();
    await sync(6);
    // As signing out does.
    db.exec("DELETE FROM jira_reads WHERE id = 'epicTypes'");
    const id = jira.add({ type: EPOS });
    await sync(6);
    expect(of('epics')).toContain(jira.made.get(id)?.key);
    expect(of('triage')).toEqual([]);
  });
});

describe('parity with reading each in full', () => {
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))(
    'random edits %i',
    async (seed) => {
      let x = seed * 7919;
      const random = () =>
        (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
      const pick = <V>(list: readonly V[]) =>
        list[Math.floor(random() * list.length)];
      const jira = listsJira();
      const changed = setup(jira);
      const whole = setup(jira);
      for (let i = 0; i < 70; i++)
        jira.add({
          project: pick(['NW', 'PA']),
          assignee: pick(['me', 'ana', null, null]),
          type: random() < 0.15 ? EPIC : TASK,
        });
      await changed.refresh();
      await whole.refresh(true);

      for (let n = 1; n <= 25; n++) {
        vi.setSystemTime(T + n * 6 * MINUTE - 3 * MINUTE);
        const edits = Math.floor(random() * 6);
        for (let e = 0; e < edits; e++) {
          const ids = [...jira.made.keys()];
          const id = pick(ids);
          const issue = jira.made.get(id)!;
          const r = random();
          if (r < 0.16) jira.edit(id, { assignee: pick(['me', 'ana', null]) });
          else if (r < 0.32) jira.edit(id, { status: pick(['1', '2', '3']) });
          else if (r < 0.44) jira.edit(id, { summary: `Edit ${n}.${e}` });
          else if (r < 0.54) {
            const epic = ids.find(
              (other) =>
                other !== id && jira.made.get(other)?.type.id === EPIC.id,
            );
            if (issue.type.id !== EPIC.id)
              jira.edit(id, { parent: issue.parent ? null : (epic ?? null) });
          } else if (r < 0.64) {
            const other = pick(ids);
            if (other !== id) jira.edit(id, { links: [other] });
          } else if (r < 0.72) {
            jira.edit(id, {
              project: issue.project === 'NW' ? 'PA' : 'NW',
              key: `${issue.project === 'NW' ? 'PA' : 'NW'}-${n}${e}0${id}`,
            });
          } else if (r < 0.8) jira.edit(id, { type: EPIC, parent: null });
          else jira.add({ assignee: pick(['me', null]) });
        }
        vi.setSystemTime(T + n * 6 * MINUTE);
        await changed.refresh();
        await whole.refresh(true);
        for (const list of LISTS)
          expect(changed.shown(list), `${list}, sync ${n}`).toEqual(
            whole.shown(list),
          );
      }
      expect(changes(jira).length).toBeGreaterThan(15);
    },
  );
});
