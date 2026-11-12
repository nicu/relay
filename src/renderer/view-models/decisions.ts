// An epic's decisions as its rail's rows (docs/plans/decision-record.md).

import type { Face } from '../../shared/data/models';
import {
  decisionMeta,
  decisionSourceText,
  type Decision,
} from '../../shared/decisions';

export interface DecisionRowView {
  id: string;
  /** What was decided. */
  text: string;
  /** `12 Nov · Ana Pop`. */
  meta: string;
  /** Who decided, drawn as their face; none when unknown. */
  by?: Face;
  /** Its tooltip: the whole text, and where it was made. */
  title: string;
  /** Whether a click opens anything: its source issue. */
  opens: boolean;
}

export function decisionRowView(
  decision: Decision,
  now: number,
): DecisionRowView {
  const where = decisionSourceText(decision.source);
  return {
    id: decision.id,
    text: decision.text,
    meta: decisionMeta(decision, now),
    ...(decision.decidedBy ? { by: decision.decidedBy } : {}),
    title: where ? `${decision.text}\n\n${where}` : decision.text,
    opens: !!decision.source,
  };
}
