// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { testDatabase } from '../../../test/db';
import type { Topic } from '../../../shared/data/topics';
import type { IssueEvidence } from '../../../shared/knowledge/evidence';
import { createEvidenceMutations } from '../../data/evidence-mutations';
import { createWrite, type Mutations } from '../../data/mutations';
import type { UndoPlan } from '../../data/undo';
import { createEvidenceRepository } from '../../db/evidence';
import { registerEvidence } from '../evidence';

vi.mock('electron', () => ({}));

// Evidence on an issue's code (docs/plans/product-knowledge.md › 10): its
// commands, each with explicit targets, on a real database; and the
// possible regressions rules read, kept fresh with each index run.

type Handler = (params: unknown, origin: { window: unknown }) => unknown;

const ref = (key: string, summary: string) => ({
  key,
  summary,
  type: 'Story',
  status: 'Done',
  category: 'done' as const,
});

const EVIDENCE: IssueEvidence = {
  key: 'NW-250',
  regressions: [],
  closedWork: {
    commits: ['c3'],
    issues: [
      {
        issue: ref('NW-247', 'Retry failed supplier emails'),
        files: ['src/emails/send.ts'],
        at: 2,
        evidence: { text: '…' },
      },
      {
        issue: ref('NW-248', 'Order confirmation email'),
        files: ['src/emails/send.ts'],
        at: 1,
        evidence: { text: '…' },
      },
    ],
  },
  tests: { commits: 1, files: 1, testFiles: [] },
};

function setup(
  options: {
    linkTypes?: { name: string; inward: string; outward: string }[];
    evidence?: IssueEvidence | null;
  } = {},
) {
  const db = testDatabase();
  const repo = createEvidenceRepository(db);
  const mutations = createEvidenceMutations({
    evidence: repo,
    now: () => 5,
  }) as unknown as Mutations;
  const steps: { plan: UndoPlan; revert: () => void }[] = [];
  const write = createWrite(
    mutations,
    (plan) => {
      const revert = plan.capture();
      plan.apply();
      steps.push({ plan, revert });
    },
    () => undefined,
  );
  const handlers = new Map<string, Handler>();
  const ran: { id: string; params: unknown }[] = [];
  const listeners: ((topics: Topic[]) => void)[] = [];
  let regressions: Record<string, string[]> = {};
  let held: ReadonlyMap<string, readonly string[]> = new Map();
  const rechecks: number[] = [];
  const changed: Topic[][] = [];
  registerEvidence(
    {
      commands: {
        handle: (id: string, fn: Handler) => void handlers.set(id, fn),
        run: async (id: string, params: unknown) =>
          void ran.push({ id, params }),
      },
      stores: { get: () => ({ rulesRunAfterSync: true }) },
      scope: { closed: false, add: () => undefined },
      errors: { record: () => undefined },
    } as never,
    {
      write,
      queries: {
        issueFields: () => ({
          data: { linkTypes: options.linkTypes ?? [] },
          syncedAt: 1,
        }),
        knowledgeIssueEvidence: async () => ({
          data: options.evidence === undefined ? EVIDENCE : options.evidence,
          syncedAt: 1,
        }),
        knowledgeRegressions: async () => ({
          data: regressions,
          syncedAt: 1,
        }),
      } as never,
      data: {
        issues: { listKeys: () => ['NW-250'] },
        sync: {
          onChanged: (listener: (topics: Topic[]) => void) => {
            listeners.push(listener);
            return () => undefined;
          },
        },
      } as never,
      inbox: {
        regressions: {
          get: () => held,
          set: (next: ReadonlyMap<string, readonly string[]>) => {
            held = next;
          },
        },
        rulesService: {
          recheckState: () => void rechecks.push(rechecks.length),
        },
      } as never,
      changed: (topics) => void changed.push(topics),
    },
  );
  const command = (id: string, params: unknown, inWindow = true) =>
    handlers.get(id)!(params, { window: inWindow ? {} : null });
  return {
    repo,
    steps,
    ran,
    command,
    rechecks,
    changed,
    held: () => held,
    announce: (topics: Topic[]) => listeners.forEach((one) => one(topics)),
    found: (next: Record<string, string[]>) => {
      regressions = next;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('a possible regression’s actions', () => {
  it('Not related is kept locally, one undo step from a window', () => {
    const t = setup();
    t.command('evidence.dismissRegression', { key: 'NW-250', cause: 'NW-247' });
    expect([...t.repo.dismissed('regression', 'NW-250')]).toEqual(['NW-247']);
    expect(t.steps.map((one) => one.plan.label)).toEqual([
      'Mark NW-247 not related to NW-250',
    ]);
    t.steps[0].revert();
    expect(t.repo.dismissed('regression', 'NW-250').size).toBe(0);

    // From MCP or a plugin: written, not recorded.
    t.command(
      'evidence.dismissRegression',
      { key: 'NW-250', cause: 'NW-248' },
      false,
    );
    expect([...t.repo.dismissed('regression', 'NW-250')]).toEqual(['NW-248']);
    expect(t.steps).toHaveLength(1);
  });

  it('links as “is caused by” where the site has it, else Relates', async () => {
    const problem = {
      name: 'Problem/Incident',
      inward: 'is caused by',
      outward: 'causes',
    };
    const caused = setup({ linkTypes: [problem] });
    expect(
      await caused.command('evidence.linkRegression', {
        key: 'NW-250',
        cause: 'NW-247',
      }),
    ).toEqual({ type: 'Problem/Incident', label: 'Caused by' });
    expect(caused.ran).toEqual([
      {
        id: 'issue.linkMention',
        params: {
          key: 'NW-250',
          otherKey: 'NW-247',
          type: 'Problem/Incident',
          side: 'inward',
        },
      },
    ]);

    const relates = setup();
    await relates.command('evidence.linkRegression', {
      key: 'NW-250',
      cause: 'NW-247',
    });
    expect(relates.ran[0].params).toMatchObject({ type: 'Relates' });
  });
});

describe('the retest list', () => {
  it('copies the closed work, one issue a line, newest first', async () => {
    const t = setup();
    expect(
      await t.command('evidence.copyRetestList', { key: 'NW-250' }),
    ).toEqual({ count: 2 });
    expect(t.ran).toEqual([
      {
        id: 'app.copyText',
        params: {
          text: 'NW-247 Retry failed supplier emails\nNW-248 Order confirmation email',
        },
      },
    ]);
  });

  it('refuses when there is none', async () => {
    const t = setup({ evidence: null });
    await expect(
      t.command('evidence.copyRetestList', { key: 'NW-250' }),
    ).rejects.toThrow('No closed issue changed the files');
  });
});

describe('what rules read', () => {
  it('reads the possible regressions again with each index run, and checks state rules when they moved', async () => {
    const t = setup();
    await settle();
    expect(t.rechecks).toEqual([]);

    t.found({ 'NW-250': ['NW-247'] });
    t.announce(['knowledge']);
    await settle();
    expect([...t.held()]).toEqual([['NW-250', ['NW-247']]]);
    expect(t.rechecks).toHaveLength(1);
    expect(t.changed).toEqual([['inbox']]);

    // The same again, or another topic: nothing to do.
    t.announce(['knowledge']);
    t.announce(['inbox']);
    await settle();
    expect(t.rechecks).toHaveLength(1);
  });
});
