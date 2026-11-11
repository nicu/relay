import type { DiagramSpec } from '../../shared/code/diagram';
import { useCodeDiagram } from '../data/useCodeDiagram';
import { runCommand } from '../hooks/useCommands';
import { useDiagramPage } from '../hooks/useDiagramCommands';
import { useDiagramLayout, useDiagramMetrics } from '../hooks/useDiagramLayout';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePlatform } from '../hooks/usePlatform';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import {
  DiagramBodyPresenter,
  DiagramHeaderPresenter,
} from '../presenters/DiagramPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { DiagramCanvas, Loader } from '../primitives';
import { diagramSummary } from '../view-models/diagramChoices';

/**
 * A diagram of the code (docs/plans/code-diagrams.md), page
 * `diagram:{spec}`: the spec drawn over the code index (`codeDiagram`),
 * laid out by ELK, each file or folder opening its history menu (what
 * changed it, the issues), a service its module map.
 */
export function DiagramPageContainer({ spec }: { spec: DiagramSpec }) {
  const diagram = useCodeDiagram(spec);
  const model = diagram.data;
  const laid = useDiagramLayout(model);
  const metrics = useDiagramMetrics();
  const actions = useDiagramPage(spec, model);
  const { shortcutFor } = usePlatform();
  const waiting = !model && diagram.status === 'loading';
  const phase = useLoaderVisible(
    waiting || (!!model?.nodes.length && laid.status === 'laying'),
  );

  const openNode = (id: string) => {
    const node = model?.nodes.find((one) => one.id === id);
    if (!node) return;
    if (node.kind === 'service')
      void runCommand('diagram.open', {
        spec: { kind: 'modules', root: node.label },
      });
    else if (node.open)
      void runCommand('knowledge.openFile', {
        repo: node.open.repo,
        path: node.open.path,
      });
  };

  const empty = (() => {
    if (diagram.status === 'error' || laid.status === 'error')
      return (
        <MessagePresenter
          testId="diagram-failed"
          tone="error"
          title="Couldn’t draw the diagram"
          detail={
            diagram.error ?? (laid.status === 'error' ? laid.error : undefined)
          }
        />
      );
    if (phase === 'loader') return <Loader size="page" label="Drawing…" />;
    if (model && !model.nodes.length)
      return (
        <MessagePresenter
          testId="diagram-empty"
          title="Nothing to draw"
          detail={
            model.notes[0] ??
            'The code index has nothing for this diagram yet. Link a repository in Settings, or index the code (⌘K › Index Code).'
          }
        />
      );
    return null;
  })();

  return (
    <IssuesViewLayout
      header={
        <DiagramHeaderPresenter
          title={model?.title ?? 'Diagram'}
          summary={
            model?.nodes.length
              ? diagramSummary(spec, model.nodes.length, model.edges.length)
              : undefined
          }
          controls={{
            onDeeper: actions.deeper,
            onShallower: actions.shallower,
            onCopyMermaid: model?.nodes.length
              ? actions.copyMermaid
              : undefined,
            onToggleOverlays: actions.toggleOverlays,
            overlaysOn: !!spec.overlays?.length,
            shortcuts: {
              deeper: shortcutFor('diagram.deeper'),
              shallower: shortcutFor('diagram.shallower'),
              copy: shortcutFor('diagram.copyMermaid'),
            },
          }}
        />
      }
      body={
        <DiagramBodyPresenter
          notes={model?.nodes.length ? model.notes : []}
          canvas={
            laid.status === 'ready' && model?.nodes.length ? (
              <DiagramCanvas
                testId="diagram-canvas"
                layout={laid.layout}
                lineH={metrics.lineH}
                pad={metrics.pad}
                label={model.title}
                onOpen={openNode}
              />
            ) : undefined
          }
          empty={empty}
        />
      }
    />
  );
}
