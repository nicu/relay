import { useState } from 'react';
import { revealLabel } from '../../shared/window-frame';
import { usePlatform } from '../hooks/usePlatform';
import { commandEntry } from '../view-models/commandEntry';
import { plural } from '../../shared/format';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { TurnCallsPresenter } from '../presenters/TurnCallsPresenter';
import type { TurnCallView } from '../view-models/conversationEntries';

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
  const [rawIds, setRawIds] = useState<ReadonlySet<string>>(new Set());
  const openMenu = useContextMenu();
  const { platform } = usePlatform();
  const flip = (id: string) => (was: ReadonlySet<string>) => {
    const next = new Set(was);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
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
      rawIds={rawIds}
      onToggle={() => setOpen((was) => !was)}
      onToggleCall={(id) => setOpenIds(flip(id))}
      onToggleRaw={(id) => setRawIds(flip(id))}
      captures={calls.flatMap((call) => call.captures)}
      onOpenCapture={({ id }) => void runCommand('browser.openCapture', { id })}
      onCaptureMenu={({ id, recording, video }, at) =>
        void openMenu(
          [
            ...(recording || video
              ? []
              : [
                  commandEntry(
                    'browser.copyCapture',
                    () => void runCommand('browser.copyCapture', { id }),
                  ),
                ]),
            commandEntry(
              'browser.revealCapture',
              () => void runCommand('browser.revealCapture', { id }),
              { label: revealLabel(platform) },
            ),
          ],
          at,
        )
      }
    />
  );
}
