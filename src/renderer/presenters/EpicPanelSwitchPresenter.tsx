import type { EpicTone, StatusKind } from '../../shared/workflow';
import { PanelTabs, StatusIcon, Swatch } from '../primitives';

export type EpicPanelView = 'epic' | 'issue';

/**
 * `■ Epic | ◐ PAY-776` in an epic page's right panel header: the epic's own
 * sections, or the issue selected in its list.
 */
export function EpicPanelSwitchPresenter({
  epicTone,
  issueKey,
  status,
  value,
  onChange,
}: {
  epicTone: EpicTone;
  issueKey: string;
  /** The selected issue's status, once stored. */
  status?: StatusKind;
  value: EpicPanelView;
  onChange: (view: EpicPanelView) => void;
}) {
  return (
    <PanelTabs
      label="Side panel"
      inline
      tabs={[
        { value: 'epic', label: 'Epic', lead: <Swatch tone={epicTone} /> },
        {
          value: 'issue',
          label: issueKey,
          lead: status && <StatusIcon kind={status} />,
        },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
