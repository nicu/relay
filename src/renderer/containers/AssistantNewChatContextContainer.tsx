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
  aboutOfRow,
  newChatContextScope,
  RECENT_MAX,
  relatedOf,
} from '../view-models/assistantContext';
import { pickedAbout } from '../view-models/composer';
import { RailListContainer } from './RailListContainer';

/** A new chat's context: the recently open issues to scope it to. */
export function AssistantNewChatContextContainer() {
  const [{ about, week }, setScope] = useNewChatScope();
  const { view: tabs } = useTabs();
  const rowMenu = useIssueRowMenu();
  const recent = tabs.recent
    .map((r) => tabs.issues[r.key])
    .filter((issue): issue is Issue => !!issue)
    .slice(0, RECENT_MAX)
    .map(relatedOf);
  // Nothing picked: My work, as the box asks it.
  const picked = pickedAbout(about);
  return (
    <AssistantContextLayout
      header={
        <AssistantContextHeaderPresenter
          scope={newChatContextScope(about, week)}
          onOpen={
            picked
              ? () => void runCommand('issue.open', { key: picked })
              : undefined
          }
          openLabel={picked ? `Open ${picked}` : undefined}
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
              // As # in the box would: the chat is about it.
              onOpen={(item) => setScope({ about: aboutOfRow(item) })}
              onMenu={(item, at) => rowMenu(item.key, at)}
            />
          }
          hint="Type # to scope the chat to one of them."
        />
      )}
    </AssistantContextLayout>
  );
}
