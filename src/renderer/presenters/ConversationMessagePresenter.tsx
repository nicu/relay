import type { MouseEvent, ReactNode } from 'react';
import {
  Avatar,
  Button,
  EventBlock,
  Facts,
  FoldButton,
  Loader,
  MenuButton,
  Note,
  Text,
  ThreadEntryFrame,
  ToneIcon,
  type IssueLinkActions,
  type MenuPoint,
} from '../primitives';
import type { ConversationEntryView } from '../view/assistantShape';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './ConversationMessagePresenter.module.css';

interface ConversationMessagePresenterProps {
  view: ConversationEntryView;
  /** The user, for their own messages. */
  me: { name: string; avatarUrl?: string };
  /** Its list's keyboard cursor is on it. */
  focused?: boolean;
  /** A hairline above it: a message follows another. */
  separated?: boolean;
  /** "Based on" is unfolded. */
  basisOpen?: boolean;
  onToggleBasis?: () => void;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  /** Being edited: the editor (with Save and Cancel) in place of the text. */
  editor?: ReactNode;
  /** An answer's menu: open, and how to open it. */
  menuOpen?: boolean;
  onMenu?: (at: MenuPoint) => void;
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  /** Post as comment, or Save to the field or description. */
  onApply?: () => void;
  onEdit?: () => void;
  onRegenerate?: () => void;
  onDiscard?: () => void;
  /** A discarded draft back. */
  onRestore?: () => void;
  /** Stops the turn in progress. */
  onStop?: () => void;
  /** Settings › Model, on the row that fixes a failure. */
  onOpenSettings?: () => void;
}

/**
 * One message of a conversation with the Assistant: the user's question or
 * recipe, an answer (its draft and what to do with it, what it read), or
 * the turn in progress with its latest steps. A row of a thread list.
 */
export function ConversationMessagePresenter({
  view,
  me,
  focused,
  separated,
  basisOpen,
  onToggleBasis,
  linkFor,
  onOpenUrl,
  editor,
  menuOpen,
  onMenu,
  onContextMenu,
  onApply,
  onEdit,
  onRegenerate,
  onDiscard,
  onRestore,
  onStop,
  onOpenSettings,
}: ConversationMessagePresenterProps) {
  const assistant = <ToneIcon name="sparkle" tone="rev" size="row" />;

  if (view.kind === 'user') {
    return (
      <EventBlock
        unread={false}
        focused={focused}
        separated={separated}
        label={`You ${view.recipe ? `ran ${view.recipe}` : 'asked'}, ${view.age}`}
      >
        <ThreadEntryFrame
          loose
          lead={<Avatar name={me.name} src={me.avatarUrl} size="sm" />}
          who="You"
          what={view.recipe ? `ran ${view.recipe}` : 'asked'}
          time={<Text variant="age">{view.age}</Text>}
        >
          {!view.recipe && (
            <MarkdownPresenter
              text={view.text}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
            />
          )}
        </ThreadEntryFrame>
      </EventBlock>
    );
  }

  if (view.kind === 'turn') {
    return (
      <EventBlock
        unread={false}
        focused={focused}
        separated={separated}
        label="Assistant is working"
      >
        <ThreadEntryFrame
          loose
          lead={assistant}
          who="Assistant"
          what={
            view.state === 'queued'
              ? 'will answer next'
              : view.recipe
                ? `is working on ${view.recipe}`
                : 'is answering'
          }
          time={<Text variant="age">{view.elapsed}</Text>}
        >
          <ol className={styles.steps}>
            {view.earlier.map((step, index) => (
              <li key={index}>
                <Text variant="detailFaint">{step}</Text>
              </li>
            ))}
            <li aria-live="polite">
              <Loader size="inline" label={view.current} />
            </li>
          </ol>
          {onStop && (
            <span className={styles.actions}>
              <Button variant="flat" size="xs" onClick={onStop}>
                Stop
              </Button>
            </span>
          )}
        </ThreadEntryFrame>
      </EventBlock>
    );
  }

  const draft = view.draft;
  let actions: ReactNode;
  if (view.error) {
    actions = (
      <>
        {view.fix && onOpenSettings && (
          <Button variant="primary" size="xs" onClick={onOpenSettings}>
            {view.fix === 'repo' ? 'Add a repository…' : 'Choose a model…'}
          </Button>
        )}
        {onRegenerate && (
          <Button
            variant={view.fix ? 'default' : 'primary'}
            size="xs"
            onClick={onRegenerate}
          >
            Retry
          </Button>
        )}
      </>
    );
  } else if (draft?.state === 'draft' && !editor) {
    actions = (
      <>
        {onApply && (
          <Button variant="primary" size="xs" onClick={onApply}>
            {draft.apply}
          </Button>
        )}
        {onEdit && (
          <Button size="xs" onClick={onEdit}>
            Edit
          </Button>
        )}
        {onRegenerate && (
          <Button variant="flat" size="xs" onClick={onRegenerate}>
            Regenerate
          </Button>
        )}
        {onDiscard && (
          <Button variant="flat" size="xs" onClick={onDiscard}>
            Discard
          </Button>
        )}
      </>
    );
  } else if (draft?.outcome) {
    actions = (
      <>
        <Text variant="detailMuted">{draft.outcome}</Text>
        {draft.state === 'discarded' && onRestore && (
          <Button variant="flat" size="xs" onClick={onRestore}>
            Restore
          </Button>
        )}
      </>
    );
  } else if (!draft && !editor && onRegenerate) {
    actions = (
      <Button variant="flat" size="xs" onClick={onRegenerate}>
        Regenerate
      </Button>
    );
  }

  return (
    <EventBlock
      unread={false}
      focused={focused}
      separated={separated}
      active={menuOpen}
      dim={draft?.state === 'discarded'}
      label={`Assistant ${view.error ? 'couldn’t answer' : 'answered'}, ${view.age}`}
      onContextMenu={onContextMenu}
      action={
        onMenu && (
          <MenuButton
            label="Answer options"
            expanded={menuOpen}
            onMenu={onMenu}
          />
        )
      }
    >
      <ThreadEntryFrame
        loose
        lead={assistant}
        who="Assistant"
        what={
          view.error
            ? 'couldn’t answer'
            : view.recipe
              ? view.recipe
              : 'answered'
        }
        time={<Text variant="age">{view.age}</Text>}
      >
        {view.note && <Note icon="info">{view.note}</Note>}
        {view.error ? (
          <Text variant="error">{view.error}</Text>
        ) : (
          // Editing: the editor; else the answer itself (`editor` may be
          // false, not only undefined).
          editor || (
            <MarkdownPresenter
              text={view.text}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              boxed={!!draft}
            />
          )
        )}
        {view.basis && onToggleBasis && (
          <div className={styles.basis}>
            <FoldButton expanded={!!basisOpen} onToggle={onToggleBasis}>
              Based on {view.basis.summary}
            </FoldButton>
            {basisOpen && (
              <Facts
                items={[
                  ...view.basis.rows.map((row) => ({
                    label: row.label,
                    value: (
                      <Text variant={row.mono ? 'mono' : 'detail'}>
                        {row.value}
                      </Text>
                    ),
                  })),
                  ...(view.basis.files.length > 0
                    ? [
                        {
                          label: 'Files',
                          value: (
                            <ul className={styles.files}>
                              {view.basis.files.map((file) => (
                                <li key={file}>
                                  <Text variant="mono" truncate>
                                    {file}
                                  </Text>
                                </li>
                              ))}
                            </ul>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </div>
        )}
        {actions && <span className={styles.actions}>{actions}</span>}
      </ThreadEntryFrame>
    </EventBlock>
  );
}
