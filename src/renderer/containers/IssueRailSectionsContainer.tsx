import type { ReactNode } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { useRailDevelopment } from '../hooks/useRailDevelopment';
import { useRailLinks } from '../hooks/useRailLinks';
import { IssueRailLayout } from '../layouts/IssueRailLayout';
import {
  DevRowPresenter,
  IssueDevelopmentPresenter,
  IssueFieldsPresenter,
  IssueLinksPresenter,
  LinkRowPresenter,
  type DevRowView,
  type FieldView,
  type LinkView,
} from '../presenters/IssueRailPresenter';
import { InlineInput } from '../primitives';
import { IssueCodeContainer } from './IssueCodeContainer';
import { IssueRelatedContainer } from './IssueRelatedContainer';
import { PluginSectionsContainer } from './PluginSectionsContainer';
import { RailListContainer } from './RailListContainer';

/**
 * The sections: what leads (an epic's Releases), Details, Development, Code,
 * Links, what plugins add (`issue.rail`), and Related when asked for.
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
  const links = useRailLinks(issueKey, data.links);
  const dev = useRailDevelopment(issueKey, data);

  return (
    <IssueRailLayout>
      {lead}
      {fields.length > 0 && <IssueFieldsPresenter fields={fields} />}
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
      <IssueCodeContainer issueKey={issueKey} />
      <IssueLinksPresenter
        count={links.views.length}
        list={
          <RailListContainer<LinkView>
            items={links.views}
            getKey={(link) => link.id}
            getLabel={(link) => link.title}
            label="Links"
            renderItem={(link, state) => (
              <LinkRowPresenter link={link} focused={state.focused} />
            )}
            onOpen={links.open}
            onMenu={links.menu}
          />
        }
        onOpenAll={links.openAll}
        onAdd={() => links.setAdding('')}
        adder={
          links.adding !== null && (
            <InlineInput
              label="Link to add"
              placeholder="Paste a link, then press Enter"
              value={links.adding}
              onChange={links.setAdding}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') links.submit();
                if (event.key === 'Escape') links.stopAdding();
              }}
              onBlur={links.stopAdding}
            />
          )
        }
      />
      <PluginSectionsContainer slot="issue.rail" context={{ key: issueKey }} />
      {related && (
        <IssueRelatedContainer issueKey={issueKey} related={data.related} />
      )}
    </IssueRailLayout>
  );
}
