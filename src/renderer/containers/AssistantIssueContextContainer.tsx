import { useMemo } from 'react';
import type { ConversationDetail } from '../../shared/conversations';
import { useIssueFieldAssistant } from '../data/useFieldAssistant';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueRichFields } from '../data/useRichFields';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { AssistantContextLayout } from '../layouts/AssistantContextLayout';
import { AssistantContextHeaderPresenter } from '../presenters/AssistantContextHeaderPresenter';
import { ContextIssueCardPresenter } from '../presenters/ContextIssueCardPresenter';
import { ContextListPresenter } from '../presenters/ContextListPresenter';
import { FieldStateRowPresenter } from '../presenters/FieldStateRowPresenter';
import { DevRowPresenter } from '../presenters/DevRowPresenter';
import type { DevRowView } from '../view-models/issueRail';
import { contextIssue } from '../view-models/assistantContext';
import { fieldStates, type FieldStatus } from '../../shared/field-suggestions';
import { usedInChat } from '../../shared/assistant';
import { RailListContainer } from './RailListContainer';

/** An issue chat's context: its issue, its text fields, what it read of code. */
export function AssistantIssueContextContainer({
  detail,
  issueKey,
}: {
  detail: ConversationDetail;
  issueKey: string;
}) {
  const { messages } = detail;
  const now = useNow(60_000);
  const issue = useIssueDetails(issueKey).data;
  const rich = useIssueRichFields(issueKey).data;
  const assistant = useIssueFieldAssistant(issueKey).data;
  const used = useMemo(() => usedInChat(messages), [messages]);

  const fields = fieldStates({
    description: issue?.description,
    fields: rich ?? [],
    suggestions: assistant?.suggestions ?? [],
    activity: issue?.activity ?? [],
    now,
  });

  return (
    <AssistantContextLayout
      header={
        <AssistantContextHeaderPresenter
          scope={{ label: issueKey, isKey: true }}
          onOpen={() => void runCommand('issues.open', { key: issueKey })}
          openLabel={`Open ${issueKey}`}
        />
      }
    >
      {issue && <ContextIssueCardPresenter issue={contextIssue(issue)} />}
      <ContextListPresenter
        title="Fields"
        list={
          <RailListContainer<FieldStatus>
            items={fields}
            getKey={(field) => field.field}
            getLabel={(field) => field.name}
            label="Fields"
            renderItem={(field, state) => (
              <FieldStateRowPresenter field={field} focused={state.focused} />
            )}
            // The field on the issue's page, unfolded (its suggestion too).
            onOpen={(field) =>
              void runCommand('issues.showSuggestion', {
                key: issueKey,
                field: field.field,
              })
            }
          />
        }
      />
      {used.length > 0 && (
        <ContextListPresenter
          title="Used in this chat"
          list={
            <RailListContainer<DevRowView>
              items={used}
              getKey={(row) => row.id}
              getLabel={(row) => row.label}
              label="Used in this chat"
              renderItem={(row, state) => (
                <DevRowPresenter row={row} focused={state.focused} />
              )}
            />
          }
        />
      )}
    </AssistantContextLayout>
  );
}
