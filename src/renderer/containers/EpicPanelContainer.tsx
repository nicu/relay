import type { ReactNode } from 'react';
import { epicTone, statusKind } from '../../shared/workflow';
import { useEpicPage } from '../data/useEpicPage';
import { epicCursorView, useIssueCursor } from '../hooks/useIssueCursor';
import { StatusIcon, Swatch } from '../primitives';
import { PagePanelContainer } from './PagePanelContainer';

/**
 * An epic page's right panel: `Epic` (its own sections, `rail`) and, while
 * an issue is selected in its list or board, that issue.
 */
export function EpicPanelContainer({
  epicKey,
  rail,
}: {
  epicKey: string;
  rail: ReactNode;
}) {
  const [cursor] = useIssueCursor();
  const selected = cursor.view === epicCursorView(epicKey) ? cursor.key : null;
  // The selected issue's status from the epic's list: known at once.
  const child = useEpicPage(epicKey).data?.children.find(
    (issue) => issue.key === selected,
  );
  return (
    <PagePanelContainer
      page={{
        label: 'Epic',
        lead: <Swatch tone={epicTone(epicKey)} />,
        body: rail,
      }}
      selected={selected}
      selectedLead={child && <StatusIcon kind={statusKind(child.status)} />}
      toolsKey={epicKey}
    />
  );
}
