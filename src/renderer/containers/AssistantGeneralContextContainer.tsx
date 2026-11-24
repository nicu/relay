import {
  type ConversationDetail,
  scopeLabel,
} from '../../shared/conversations';
import { runCommand } from '../hooks/useCommands';
import { useGeneralChatContext } from '../hooks/useGeneralChatContext';
import { useIssueRowMenu } from '../hooks/useIssueRowMenu';
import { AssistantContextLayout } from '../layouts/AssistantContextLayout';
import { AssistantContextHeaderPresenter } from '../presenters/AssistantContextHeaderPresenter';
import { ContextListPresenter } from '../presenters/ContextListPresenter';
import { ContextRuleCardPresenter } from '../presenters/ContextRuleCardPresenter';
import { EpicProgressRowPresenter } from '../presenters/EpicProgressRowPresenter';
import { RelatedRowPresenter } from '../presenters/RelatedRowPresenter';
import type { RelatedView } from '../view-models/issueRail';
import { RailListContainer } from './RailListContainer';

/**
 * A chat's context: the issues it tags, then the issues and epics its
 * answers mention (a rule's: the rule first, its sentence and when it last
 * matched).
 */
export function AssistantGeneralContextContainer({
  detail,
}: {
  detail: ConversationDetail;
}) {
  const rowMenu = useIssueRowMenu();
  const context = useGeneralChatContext(detail);
  const { scope, rule, ruleCard, tagged, mentioned, epics } = context;
  const label = rule ? rule.name : scopeLabel(scope);
  return (
    <AssistantContextLayout
      header={
        <AssistantContextHeaderPresenter
          scope={{ label }}
          onOpen={context.open}
          openLabel={`Open ${label}`}
        />
      }
    >
      {ruleCard && <ContextRuleCardPresenter rule={ruleCard} />}
      {scope?.kind === 'rule' && !rule && (
        <ContextListPresenter
          title="Rule"
          list={null}
          hint="This rule was deleted."
        />
      )}
      {tagged.length > 0 && (
        <ContextListPresenter
          title="Tagged"
          count={tagged.length}
          list={
            <RailListContainer<RelatedView>
              items={tagged}
              getKey={(item) => item.key}
              getLabel={(item) => `${item.key} ${item.summary}`}
              label="Tagged"
              renderItem={(item, state) => (
                <RelatedRowPresenter item={item} focused={state.focused} />
              )}
              onOpen={(item) =>
                void runCommand('issues.open', { key: item.key })
              }
              onMenu={(item, at) => rowMenu(item.key, at)}
            />
          }
        />
      )}
      {mentioned.length > 0 && (
        <ContextListPresenter
          title="Mentioned"
          count={context.mentionedCount}
          hint={
            context.moreMentioned > 0
              ? `+${context.moreMentioned} more`
              : undefined
          }
          list={
            <RailListContainer<RelatedView>
              items={mentioned}
              getKey={(item) => item.key}
              getLabel={(item) => `${item.key} ${item.summary}`}
              label="Mentioned"
              renderItem={(item, state) => (
                <RelatedRowPresenter item={item} focused={state.focused} />
              )}
              onOpen={(item) =>
                void runCommand('issues.open', { key: item.key })
              }
              onMenu={(item, at) => rowMenu(item.key, at)}
            />
          }
        />
      )}
      {epics.length > 0 && (
        <ContextListPresenter
          title="Epics"
          list={
            <RailListContainer<(typeof epics)[number]>
              items={epics}
              getKey={(epic) => epic.key}
              getLabel={(epic) => epic.name}
              label="Epics"
              renderItem={(epic, state) => (
                <EpicProgressRowPresenter
                  name={epic.name}
                  tone={epic.tone}
                  progress={epic.progress}
                  focused={state.focused}
                />
              )}
              onOpen={(epic) =>
                void runCommand('issues.open', { key: epic.key })
              }
              onMenu={(epic, at) => rowMenu(epic.key, at)}
            />
          }
        />
      )}
    </AssistantContextLayout>
  );
}
