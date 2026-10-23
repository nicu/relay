import { useState } from 'react';
import { plural } from '../../shared/format';
import { TurnCallsPresenter } from '../presenters/TurnCallsPresenter';
import type { TurnCallView } from '../view/assistantShape';

/**
 * An answer's tool calls (docs/assistant.md › Turns): while the turn runs,
 * a row each; once answered, folded behind `› 3 tool calls` with the
 * answer's timing beside it. Which rows are open is this chat's, for now.
 */
export function TurnCallsContainer({
  calls,
  folded,
  timing,
}: {
  calls: TurnCallView[];
  /** A finished answer: the list folds behind one row. */
  folded?: boolean;
  /** How long the answer took, beside the folded row. */
  timing?: string;
}) {
  const [open, setOpen] = useState(false);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  if (calls.length === 0 && !timing) return null;
  return (
    <TurnCallsPresenter
      calls={calls}
      summary={
        folded
          ? {
              label: plural(calls.length, 'tool call'),
              detail: timing,
            }
          : undefined
      }
      open={open}
      openIds={openIds}
      onToggle={() => setOpen((was) => !was)}
      onToggleCall={(id) =>
        setOpenIds((was) => {
          const next = new Set(was);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })
      }
    />
  );
}
