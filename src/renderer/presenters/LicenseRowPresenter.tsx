import { Button, SettingsLicenseText, SettingsRow } from '../primitives';

export interface LicenseRowView {
  name: string;
  version: string;
  /** The searched run of `name`, `[start, end)`. */
  match?: [number, number];
  text: string;
  expanded: boolean;
}

/** One package: its name and version, Show / Hide, then its license text when shown. */
export function LicenseRowPresenter({
  row,
  onToggle,
}: {
  row: LicenseRowView;
  onToggle: () => void;
}) {
  return (
    <>
      <SettingsRow
        testId={{ id: 'settings-license', 'data-package': row.name }}
        rowId={`licenses.${row.name}@${row.version}`}
        label={row.name}
        match={row.match}
        description={
          row.text ? row.version : `${row.version} · no license file`
        }
      >
        {row.text && (
          <Button
            testId="settings-license-toggle"
            size="control"
            variant="raised"
            onClick={onToggle}
          >
            {row.expanded ? 'Hide' : 'Show'}
          </Button>
        )}
      </SettingsRow>
      {row.expanded && (
        <SettingsLicenseText testId="settings-license-text">
          {row.text}
        </SettingsLicenseText>
      )}
    </>
  );
}
