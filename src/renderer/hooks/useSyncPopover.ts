import { useRef, useState } from 'react';
import { useSyncFailures } from '../data/useSyncStatus';
import { useCommandHandler } from './useCommands';
import { useDismiss } from './useDismiss';
import { useKnowledgeStatus } from './useKnowledgeStatus';
import { useStore } from './useStore';
import { knowledgeSyncStep } from '../view-models/knowledge';

/**
 * Whether the sync status's list (the changes not in Jira, what failed to
 * sync, Fetch Everything's and product knowledge's progress) can open and
 * is open, with `outbox.showChanges` toggling it, anchored on `anchorRef`.
 * It closes on a press outside, and once there's nothing left to list.
 */
export function useSyncPopover() {
  const fetchAll = useStore('issues.fetchEverything');
  const outbox = useStore('outbox');
  const failures = useSyncFailures();
  // Product knowledge's indexing is one more row of the same list.
  const knowledgeStep = knowledgeSyncStep(useKnowledgeStatus());
  const openable =
    outbox.entries.length + failures.length > 0 ||
    fetchAll.running ||
    !!knowledgeStep;

  const [open, setOpen] = useState(false);
  const shown = open && openable;
  const popoverRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  useDismiss(shown, [popoverRef, anchorRef], () => setOpen(false));
  useCommandHandler(
    'outbox.showChanges',
    () => {
      setAnchor(anchorRef.current);
      setOpen((was) => !was);
    },
    openable,
  );
  return {
    openable,
    shown,
    anchor,
    anchorRef,
    popoverRef,
    knowledgeStep,
    close: () => setOpen(false),
  };
}
