// The registry's `codeDiagram` (docs/plans/code-diagrams.md): a spec drawn
// by the code index's reader process (`codeDiagram` there, over code.db),
// with what only product knowledge knows: an epic's changed files
// (`knowledgeIssueCode`) and, when asked, the issues and recent commits on
// each file or folder drawn (`knowledgeCodeIssues`). Both indexes are
// local, so a diagram draws offline.

import { applyOverlays, overlayOf } from '../../shared/code/diagram-choice';
import type {
  DiagramModel,
  DiagramNode,
  DiagramSpec,
  FocusFile,
} from '../../shared/code/diagram';
import type { Snapshot } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import type { Queries } from '../data/queries';
import type { CodeQueryName } from './queries';

/** Most nodes a diagram reads product knowledge for. */
const MAX_OVERLAID = 60;

export interface DiagramQueryDeps {
  /** Asks the code index's reader process. */
  ask: (query: CodeQueryName, params: unknown) => Promise<unknown>;
  knowledge: Pick<Queries, 'knowledgeIssueCode' | 'knowledgeCodeIssues'>;
  now: () => number;
}

export function createDiagramQueries(
  deps: DiagramQueryDeps,
): Pick<Queries, 'codeDiagram'> {
  /** The files an epic's commits (and its issues') changed, still at HEAD. */
  const epicFiles = async (key: string): Promise<FocusFile[]> => {
    const { data } = await deps.knowledge.knowledgeIssueCode({ key });
    return (data?.files ?? [])
      .filter((file) => file.current)
      .map(({ repo, path, commits, issues }) => ({
        repo,
        path,
        commits,
        issues,
      }));
  };

  const overlays = async (model: DiagramModel) => {
    const found = new Map<string, NonNullable<DiagramNode['overlay']>>();
    const open = model.nodes
      .filter((node) => node.open?.path)
      .slice(0, MAX_OVERLAID);
    const now = deps.now();
    const asked = new Set(model.spec.overlays);
    await Promise.all(
      open.map(async (node) => {
        const { repo, path } = node.open!;
        const { data } = await deps.knowledge.knowledgeCodeIssues({
          repo,
          path,
        });
        const overlay = overlayOf(data, now);
        // Only what was asked for.
        found.set(node.id, {
          issues: asked.has('issues') ? overlay.issues : 0,
          commits: asked.has('commits') ? overlay.commits : 0,
          keys: asked.has('issues') ? overlay.keys : [],
        });
      }),
    );
    return applyOverlays(model, found);
  };

  return {
    async codeDiagram({
      spec,
    }: {
      spec: DiagramSpec;
    }): Promise<Snapshot<DiagramModel>> {
      const focus =
        spec.kind === 'epic' && spec.root
          ? await epicFiles(spec.root.toUpperCase())
          : undefined;
      let model = (await deps.ask('codeDiagram', {
        spec,
        ...(focus ? { focus } : {}),
      })) as DiagramModel;
      if (spec.overlays?.length) model = await overlays(model);
      const readsKnowledge = !!focus || !!spec.overlays?.length;
      return {
        data: model,
        syncedAt: null,
        ...(readsKnowledge ? { dependsOn: [topics.knowledge()] } : {}),
      };
    },
  };
}
