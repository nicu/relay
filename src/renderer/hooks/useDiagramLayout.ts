import { useEffect, useMemo, useState } from 'react';
import type { ELK as Elk } from 'elkjs/lib/elk-api';
import type { DiagramModel } from '../../shared/code/diagram';
import {
  elkGraphOf,
  layoutFromElk,
  sequenceLayout,
  type DiagramLayout,
  type DiagramMetrics,
} from '../view-models/diagramLayout';
import { useTokenPx } from './useTokenPx';

/**
 * One ELK for the window, loaded the first time a diagram shows (it's
 * large, and most windows never draw one); it keeps no state between
 * layouts.
 */
let elk: Promise<Elk> | null = null;
const loadElk = () =>
  (elk ??= import('elkjs/lib/elk.bundled.js').then(
    ({ default: ELK }) => new ELK(),
  ));

/** The diagram's sizes, from tokens, so text fits its boxes at any font size. */
export function useDiagramMetrics(): DiagramMetrics {
  const charW = useTokenPx('--diagram-char-w');
  const lineH = useTokenPx('--diagram-line-h');
  const pad = useTokenPx('--diagram-pad');
  const gap = useTokenPx('--diagram-gap');
  return useMemo(() => ({ charW, lineH, pad, gap }), [charW, lineH, pad, gap]);
}

export type DiagramLayoutState =
  | { status: 'laying' }
  | { status: 'ready'; layout: DiagramLayout }
  | { status: 'error'; error: string };

/**
 * Where a diagram's parts go: a sequence at once (its own rule), a flow
 * from ELK's layered layout (async, in the window; a few hundred nodes at
 * most). Laid again when the model or the font size changes.
 */
export function useDiagramLayout(
  model: DiagramModel | undefined,
): DiagramLayoutState {
  const metrics = useDiagramMetrics();
  const sequence = useMemo(
    () =>
      model?.layout === 'sequence' ? sequenceLayout(model, metrics) : null,
    [model, metrics],
  );
  const [flow, setFlow] = useState<DiagramLayoutState>({ status: 'laying' });
  useEffect(() => {
    if (!model || model.layout !== 'flow') return;
    let current = true;
    setFlow({ status: 'laying' });
    loadElk()
      .then((one) => one.layout(elkGraphOf(model, metrics)))
      .then((laid) => {
        if (current)
          setFlow({
            status: 'ready',
            layout: layoutFromElk(model, laid, metrics),
          });
      })
      .catch((error: unknown) => {
        if (current)
          setFlow({
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      current = false;
    };
  }, [model, metrics]);
  if (sequence) return { status: 'ready', layout: sequence };
  return flow;
}
