import type { ReactNode } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { useRailDevelopment } from '../hooks/useRailDevelopment';
import { useRailFolds } from '../hooks/useRailFolds';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import { DevRowPresenter } from '../presenters/DevRowPresenter';
import { IssueDevelopmentPresenter } from '../presenters/IssueDevelopmentPresenter';
import { IssueFieldsPresenter } from '../presenters/IssueFieldsPresenter';
import {
  type DevRowView,
  type FieldView,
  fieldRows,
} from '../view-models/issueRail';
import { RailFoldsContext } from '../primitives';
import { IssueConnectionsContainer } from './IssueConnectionsContainer';
import { IssueRelatedContainer } from './IssueRelatedContainer';
import { RailListContainer } from './RailListContainer';

/**
 * The sections: what leads (an epic's Releases), Details, Development,
 * Connections (what Relay finds), and Linked work (Jira's) when asked for.
 * Each folds from its heading, and stays as it was left (`useRailFolds`).
 */
export function IssueRailSectionsContainer({
  issueKey,
  data,
  fields,
  lead,
  related,
}: {
  issueKey: string;
  data: IssueDetails;
  fields: FieldView[];
  lead?: ReactNode;
  related?: boolean;
}) {
  const dev = useRailDevelopment(issueKey, data);
  const folds = useRailFolds();

  return (
    <RailFoldsContext.Provider value={folds}>
      <IssueRailLayout>
        {lead}
        {fields.length > 0 && (
          <IssueFieldsPresenter fields={fieldRows(fields)} />
        )}
        <IssueDevelopmentPresenter
          state={dev.state}
          list={
            <RailListContainer<DevRowView>
              items={dev.rows}
              getKey={(row) => row.id}
              getLabel={(row) => row.label}
              label="Development"
              renderItem={(row, state) => (
                <DevRowPresenter row={row} focused={state.focused} />
              )}
              onOpen={(row) => row.onOpen?.()}
            />
          }
          hint={dev.hint}
          onOpenAll={dev.onOpenPullRequest}
        />
        <IssueConnectionsContainer
          key={issueKey}
          issueKey={issueKey}
          related={data.related}
          webLinks={data.links}
        />
        {related && (
          <IssueRelatedContainer
            issueKey={issueKey}
            related={data.related}
            webLinks={data.links}
          />
        )}
      </IssueRailLayout>
    </RailFoldsContext.Provider>
  );
}
