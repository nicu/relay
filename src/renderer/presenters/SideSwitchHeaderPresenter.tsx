import type { ReactNode } from 'react';
import { HeaderBar } from '../primitives';

/**
 * A side panel's header holding only its one switch (the chat as the
 * panel's tab, a panel with nothing else in its header).
 */
export function SideSwitchHeaderPresenter({
  sideSwitch,
}: {
  sideSwitch: ReactNode;
}) {
  return <HeaderBar testId="side-switch-header" dense tabs={sideSwitch} />;
}
