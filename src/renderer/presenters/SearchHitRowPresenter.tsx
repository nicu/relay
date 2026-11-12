import { EntryRow, Icon, MarkedText, Text, type IconName } from '../primitives';

/**
 * A comment, description, commit, file, doc or decision the Search page
 * found: what it's on, its line with the words marked, where it is, and
 * its age.
 */
export function SearchHitRowPresenter({
  id,
  kind,
  icon,
  lead,
  runs,
  detail,
  meta,
  selected,
  focused,
}: {
  id: string;
  kind: string;
  icon: IconName;
  lead: string;
  runs: readonly { text: string; hit?: boolean }[];
  detail: string;
  meta: string;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <EntryRow
      testId={{ id: 'search-hit', 'data-kind': kind, 'data-hit-id': id }}
      selected={selected}
      focused={focused}
      icon={<Icon name={icon} size="sm" />}
      title={
        <>
          <Text testId="search-hit-lead" variant="issueKey">
            {lead}
          </Text>
          <MarkedText testId="search-hit-line" runs={runs} />
        </>
      }
      detail={
        <Text testId="search-hit-detail" variant="meta" truncate>
          {detail}
        </Text>
      }
      end={
        <Text testId="search-hit-age" variant="age">
          {meta}
        </Text>
      }
    />
  );
}
