import type { Issue } from '../../shared/data/models';
import { runCommand } from '../hooks/useCommands';
import { useIssueRowMenu } from '../hooks/useIssueRowMenu';
import { useNewChatScope } from '../hooks/useNewChatScope';
import { useTabs } from '../hooks/useTabs';
import { AssistantContextLayout } from '../layouts/AssistantContextLayout';
import {
  AssistantContextHeaderPresenter,
  ContextListPresenter,
} from '../presenters/AssistantContextPresenter';
import {
  RelatedRowPresenter,
  type RelatedView,
} from '../presenters/IssueRailPresenter';
import {
  newChatContextScope,
  RECENT_MAX,
  relatedOf,
} from '../view-models/assistantContext';
import { RailListContainer } from './RailListContainer';

/** A new chat's context: its scope, and the recently open issues to tag. */
export function AssistantNewChatContextContainer() {
  const [{ about, week }] = useNewChatScope();
  const { view: tabs } = useTabs();
  const rowMenu = useIssueRowMenu();
  const recent = tabs.recent
    .map((r) => tabs.issues[r.key])
    .filter((issue): issue is Issue => !!issue)
    .slice(0, RECENT_MAX)
    .map(relatedOf);
  return (
    <AssistantContextLayout
      header={
        <AssistantContextHeaderPresenter
          scope={newChatContextScope(about, week)}
        />
      }
    >
      {recent.length > 0 && (
        <ContextListPresenter
          title="Recently open"
          list={
            <RailListContainer<RelatedView>
              items={recent}
              getKey={(item) => item.key}
              getLabel={(item) => `${item.key} ${item.summary}`}
              label="Recently open"
              renderItem={(item, state) => (
                <RelatedRowPresenter item={item} focused={state.focused} />
              )}
              // As # in the box would: the chat tags it (`#KEY` in its box).
              onOpen={(item) =>
                void runCommand('assistant.chatAbout', { key: item.key })
              }
              onMenu={(item, at) => rowMenu(item.key, at)}
            />
          }
          hint="Type # to tag one of them."
        />
      )}
    </AssistantContextLayout>
  );
}
