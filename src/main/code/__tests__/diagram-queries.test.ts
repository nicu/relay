// @vitest-environment node
// The registry's codeDiagram: the code index's reader draws, main adds
// what product knowledge knows (an epic's files, overlays on what's drawn).
import { describe, expect, it } from 'vitest';
import type { DiagramModel, DiagramSpec } from '../../../shared/code/diagram';
import { createDiagramQueries } from '../diagram-queries';

const NOW = Date.UTC(2026, 10, 11);
const DAY = 24 * 60 * 60 * 1000;

const drawn = (spec: DiagramSpec): DiagramModel => ({
  spec,
  title: 'Module map · shop',
  layout: 'flow',
  nodes: [
    {
      id: 'module:shop/src/data',
      kind: 'module',
      label: 'data',
      open: { repo: 'shop', path: 'src/data/' },
    },
    { id: 'module:shop', kind: 'module', label: 'shop' },
  ],
  edges: [],
  groups: [],
  notes: [],
});

function harness() {
  const asked: unknown[] = [];
  const histories: { repo?: string; path: string }[] = [];
  const queries = createDiagramQueries({
    ask: async (query, params) => {
      asked.push({ query, params });
      return drawn((params as { spec: DiagramSpec }).spec);
    },
    knowledge: {
      knowledgeIssueCode: async () => ({
        data: {
          files: [
            {
              repo: 'shop',
              path: 'src/a.ts',
              commits: 2,
              lastAt: NOW,
              current: true,
              issues: 1,
            },
            {
              repo: 'shop',
              path: 'src/old.ts',
              commits: 1,
              lastAt: NOW,
              current: false,
              issues: 1,
            },
          ],
        } as never,
        syncedAt: null,
      }),
      knowledgeCodeIssues: async (params) => {
        histories.push(params);
        return {
          data: {
            repo: params.repo ?? null,
            path: params.path,
            commits: [
              {
                repo: 'shop',
                sha: 'a',
                subject: '',
                at: NOW - DAY,
                author: null,
                merged: true,
                release: null,
                keys: ['PAY-1'],
                files: 1,
              },
              {
                repo: 'shop',
                sha: 'b',
                subject: '',
                at: NOW - 60 * DAY,
                author: null,
                merged: true,
                release: null,
                keys: ['PAY-2'],
                files: 1,
              },
            ],
            issues: [
              {
                issue: {
                  key: 'PAY-1',
                  summary: '',
                  type: 'Story',
                  status: 'Done',
                  category: 'done',
                },
                commits: 1,
              },
              {
                issue: {
                  key: 'PAY-2',
                  summary: '',
                  type: 'Story',
                  status: 'Done',
                  category: 'done',
                },
                commits: 1,
              },
            ],
          },
          syncedAt: null,
        };
      },
    },
    now: () => NOW,
  });
  return { queries, asked, histories };
}

describe('codeDiagram', () => {
  it('draws an epic from the files its commits changed that are still there', async () => {
    const { queries, asked } = harness();
    const { dependsOn } = await queries.codeDiagram({
      spec: { kind: 'epic', root: 'pay-1' },
    });
    expect(asked).toEqual([
      {
        query: 'codeDiagram',
        params: {
          spec: { kind: 'epic', root: 'pay-1' },
          focus: [{ repo: 'shop', path: 'src/a.ts', commits: 2, issues: 1 }],
        },
      },
    ]);
    // Knowledge's next run draws it again.
    expect(dependsOn).toEqual(['knowledge']);
  });

  it('lays only the overlays asked for over what opens as a file or folder', async () => {
    const { queries, histories } = harness();
    const { data } = await queries.codeDiagram({
      spec: { kind: 'modules', root: 'shop', overlays: ['issues'] },
    });
    expect(histories).toEqual([{ repo: 'shop', path: 'src/data/' }]);
    expect(data.nodes[0].overlay).toEqual({
      issues: 2,
      commits: 0,
      keys: ['PAY-1', 'PAY-2'],
    });
    expect(data.nodes[1].overlay).toBeUndefined();
    const commits = await queries.codeDiagram({
      spec: { kind: 'modules', root: 'shop', overlays: ['commits'] },
    });
    expect(commits.data.nodes[0].overlay).toEqual({
      issues: 0,
      commits: 1,
      keys: [],
    });
  });

  it('reads no knowledge for a plain diagram', async () => {
    const { queries, histories } = harness();
    const snapshot = await queries.codeDiagram({ spec: { kind: 'services' } });
    expect(histories).toEqual([]);
    expect(snapshot.dependsOn).toBeUndefined();
  });
});
