import { RepoMatchRow, SettingsLineAdd, SettingsLines } from '../primitives';

export interface RepoMatchView {
  id: string;
  name: string;
  /** "matched for INSURANCE, PAY · auto", "not matched yet". */
  note: string;
}

/**
 * Settings › Assistant › Code: the linked repositories and how each is
 * matched; each opens where it's edited. With none, a line to add one.
 */
export function SettingsRepoMatchesPresenter({
  rowId,
  repos,
  addLabel,
  onOpen,
}: {
  rowId: string;
  repos: RepoMatchView[];
  /** "Add a repository…": shown while there is none. */
  addLabel: string;
  onOpen: () => void;
}) {
  return (
    <SettingsLines rowId={rowId}>
      {repos.length === 0 ? (
        <SettingsLineAdd onClick={onOpen}>{addLabel}</SettingsLineAdd>
      ) : (
        repos.map((repo) => (
          <RepoMatchRow
            key={repo.id}
            name={repo.name}
            note={repo.note}
            onClick={onOpen}
          />
        ))
      )}
    </SettingsLines>
  );
}
