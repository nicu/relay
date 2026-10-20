import {
  Button,
  Card,
  Facts,
  FoldButton,
  Loader,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import type { AssistantDraftView } from '../view/assistantShape';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './AssistantDraftPresenter.module.css';

interface AssistantDraftPresenterProps {
  view: AssistantDraftView;
  /** "Based on" is unfolded. */
  basisOpen: boolean;
  onToggleBasis: () => void;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  onCancel: () => void;
  onPost: () => void;
  /** None while there's no composer to edit in. */
  onEdit?: () => void;
  onRegenerate: () => void;
  onDiscard: () => void;
  onOpenSettings: () => void;
}

/**
 * The Assistant's suggestion in an issue's thread: what it's doing while it
 * runs, then its draft to post, edit or discard, or why it failed. A card,
 * not a comment: nothing is in Jira until it's posted.
 */
export function AssistantDraftPresenter({
  view,
  basisOpen,
  onToggleBasis,
  linkFor,
  onOpenUrl,
  onCancel,
  onPost,
  onEdit,
  onRegenerate,
  onDiscard,
  onOpenSettings,
}: AssistantDraftPresenterProps) {
  const head = (
    <span className={styles.head}>
      <ToneIcon name="sparkle" tone="rev" size="sm" />
      <span className={styles.what}>
        <Text variant="body">Assistant</Text>{' '}
        <Text variant="detailMuted">
          {view.state === 'running'
            ? `is drafting ${view.job.toLowerCase()}`
            : view.state === 'done'
              ? `suggests ${view.job.toLowerCase()}`
              : `couldn’t draft ${view.job.toLowerCase()}`}
        </Text>
      </span>
      <Text variant="age">
        {view.state === 'running' ? view.elapsed : view.age}
      </Text>
    </span>
  );

  if (view.state === 'running') {
    return (
      <Card>
        <section className={styles.card} aria-label="Assistant suggestion">
          {head}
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
          <span className={styles.actions}>
            <Button variant="flat" size="xs" onClick={onCancel}>
              Cancel
            </Button>
          </span>
        </section>
      </Card>
    );
  }

  if (view.state === 'failed') {
    return (
      <Card>
        <section className={styles.card} aria-label="Assistant suggestion">
          {head}
          <Text variant="error">{view.error}</Text>
          <span className={styles.actions}>
            {view.fix && (
              <Button variant="primary" size="xs" onClick={onOpenSettings}>
                {view.fix === 'repo' ? 'Link a repository…' : 'Choose a model…'}
              </Button>
            )}
            <Button
              variant={view.fix ? 'default' : 'primary'}
              size="xs"
              onClick={onRegenerate}
            >
              Retry
            </Button>
            <Button variant="flat" size="xs" onClick={onDiscard}>
              Dismiss
            </Button>
          </span>
        </section>
      </Card>
    );
  }

  return (
    <Card>
      <section className={styles.card} aria-label="Assistant suggestion">
        {head}
        <MarkdownPresenter
          text={view.text}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
          boxed
        />
        {view.basis && (
          <div className={styles.basis}>
            <FoldButton expanded={basisOpen} onToggle={onToggleBasis}>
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
        <span className={styles.actions}>
          <Button variant="primary" size="xs" onClick={onPost}>
            Post as comment
          </Button>
          <Button
            size="xs"
            onClick={onEdit}
            disabled={!onEdit}
            title={onEdit ? undefined : 'Once the comments have loaded'}
          >
            Edit
          </Button>
          <Button variant="flat" size="xs" onClick={onRegenerate}>
            Regenerate
          </Button>
          <Button variant="flat" size="xs" onClick={onDiscard}>
            Discard
          </Button>
        </span>
      </section>
    </Card>
  );
}
