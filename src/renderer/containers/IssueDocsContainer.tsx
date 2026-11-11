import type { IssueDetails } from '../../shared/data/queries';
import { useIssueDocs } from '../hooks/useIssueDocs';
import {
  IssueDocsPresenter,
  LinkRowPresenter,
  RelatedGroupPresenter,
} from '../presenters/IssueRailPresenter';
import { InlineInput } from '../primitives';
import { docCount, docRowKey, type DocRow } from '../view-models/docs';
import { RailListContainer } from './RailListContainer';

/**
 * An issue's or epic's Docs (docs/plans/doc-sources.md), in the rail: the
 * docs it sees, by where they're listed, each with its snapshot's state;
 * a link found in its text is made a doc with its Add button. A doc opens
 * in the browser; its menu refreshes, shares with the project or removes
 * it. All through `docs.*` commands (`useIssueDocs`).
 */
export function IssueDocsContainer({
  issueKey,
  data,
}: {
  issueKey: string;
  data: IssueDetails;
}) {
  const docs = useIssueDocs(issueKey, data);
  const adding = docs.adding;

  return (
    <IssueDocsPresenter
      count={docCount(docs.docs)}
      onRefresh={docs.refreshAll}
      onAdd={() => docs.startAdding('own')}
      onAddToProject={() => docs.startAdding('project')}
      adder={
        adding && (
          <InlineInput
            label={
              adding.target === 'own' ? 'Doc to add' : 'Project doc to add'
            }
            placeholder={
              adding.target === 'own'
                ? 'Paste a doc’s link, then press Enter'
                : `A link or file for all of ${data.issue.projectKey}, then Enter`
            }
            value={adding.text}
            onChange={docs.setText}
            autoFocus
            onKeyDown={(event) => {
              if (event.key === 'Enter') docs.submit();
              if (event.key === 'Escape') docs.stopAdding();
            }}
            onBlur={docs.stopAdding}
          />
        )
      }
      list={
        <RailListContainer<DocRow>
          items={docs.rows}
          getKey={docRowKey}
          getLabel={(row) =>
            row.kind === 'group' ? row.title : row.view.title
          }
          label="Docs"
          isSelectable={(row) => row.kind !== 'group'}
          renderItem={(row, state) =>
            row.kind === 'group' ? (
              <RelatedGroupPresenter title={row.title} count={row.count} />
            ) : (
              <LinkRowPresenter link={row.view} focused={state.focused} />
            )
          }
          onOpen={docs.open}
          onMenu={docs.menu}
        />
      }
    />
  );
}
