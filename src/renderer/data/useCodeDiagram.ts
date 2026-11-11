import type { DiagramModel, DiagramSpec } from '../../shared/code/diagram';
import { useDataQuery, type ReadResult } from './useDataQuery';

// The code index's diagrams (docs/plans/code-diagrams.md). Local: an index
// run changes the `code` topic (and an epic's or overlaid one's
// `knowledge`), and it reads again.

/** A view spec drawn over the code index. */
export function useCodeDiagram(spec: DiagramSpec): ReadResult<DiagramModel> {
  return useDataQuery('codeDiagram', { spec });
}
