import type { ReactNode } from 'react';
import { HeaderBar } from '../primitives';

/**
 * The side panel's Assistant header: its one switch (`Details · ✦
 * Assistant`) and nothing else (reference/assistant-current §1); the
 * chat's own buttons are on the toolbar row under it.
 */
export function AssistantSidebarHeaderPresenter({
  sideSwitch,
}: {
  sideSwitch: ReactNode;
}) {
  return (
    <HeaderBar testId="assistant-sidebar-header" dense tabs={sideSwitch} />
  );
}
