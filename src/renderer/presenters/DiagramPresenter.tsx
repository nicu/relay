import type { ReactNode } from 'react';
import {
  Button,
  GhostButton,
  HeaderBar,
  ProseCodeBlock,
  Text,
} from '../primitives';
import styles from './DiagramPresenter.module.css';

/** A diagram page's buttons, each a command's; none when it can't step. */
export interface DiagramControls {
  onShallower?: () => void;
  onDeeper?: () => void;
  onCopyMermaid?: () => void;
  onToggleOverlays: () => void;
  overlaysOn: boolean;
  shortcuts: { deeper?: string; shallower?: string; copy?: string };
}

/**
 * `Module map · shop/src   12 nodes · depth 2` … `Shallower` `Deeper`
 * `Issues and commits` `Copy Mermaid`.
 */
export function DiagramHeaderPresenter({
  title,
  summary,
  controls,
}: {
  title: string;
  summary?: string;
  controls: DiagramControls;
}) {
  return (
    <HeaderBar
      testId="diagram-header"
      controls
      actions={
        <>
          {controls.onShallower && (
            <GhostButton
              testId="diagram-shallower"
              icon="collapse-all"
              label="Shallower"
              shortcut={controls.shortcuts.shallower}
              onClick={controls.onShallower}
            />
          )}
          {controls.onDeeper && (
            <GhostButton
              testId="diagram-deeper"
              icon="expand-all"
              label="Deeper"
              shortcut={controls.shortcuts.deeper}
              onClick={controls.onDeeper}
            />
          )}
          <GhostButton
            testId="diagram-overlays"
            icon="history"
            label="Issues and commits"
            pressed={controls.overlaysOn}
            onClick={controls.onToggleOverlays}
          />
          {controls.onCopyMermaid && (
            <GhostButton
              testId="diagram-copy-mermaid"
              icon="copy"
              label="Copy Mermaid"
              shortcut={controls.shortcuts.copy}
              onClick={controls.onCopyMermaid}
            />
          )}
        </>
      }
    >
      <Text testId="diagram-title" variant="viewTitle" as="h1">
        {title}
      </Text>
      {summary && (
        <Text testId="diagram-summary" variant="meta">
          {summary}
        </Text>
      )}
    </HeaderBar>
  );
}

/**
 * The diagram, scrolling both ways, with what it couldn't show above it;
 * `empty` (a loader, or why there's nothing) in its place when there's
 * nothing to draw.
 */
export function DiagramBodyPresenter({
  notes,
  canvas,
  empty,
}: {
  notes: string[];
  canvas?: ReactNode;
  empty?: ReactNode;
}) {
  return (
    <div data-testid="diagram-body" className={styles.body}>
      {notes.length > 0 && (
        <ul data-testid="diagram-notes" className={styles.notes}>
          {notes.map((note) => (
            <li key={note}>
              <Text testId="diagram-note" variant="meta">
                {note}
              </Text>
            </li>
          ))}
        </ul>
      )}
      {canvas ? (
        <div className={styles.scroll}>{canvas}</div>
      ) : (
        <div className={styles.empty}>{empty}</div>
      )}
    </div>
  );
}

/**
 * A diagram Relay wrote as Mermaid, in an answer: Open diagram (its page,
 * drawn and clickable) over the Mermaid, kept to paste into Jira or GitHub.
 */
export function DiagramCodeBlockPresenter({
  language,
  text,
  onOpen,
}: {
  language: string;
  text: string;
  onOpen: () => void;
}) {
  return (
    <div className={styles.codeBlock}>
      <div>
        <Button
          testId="chat-diagram-open"
          size="xs"
          lead="outline"
          onClick={onOpen}
        >
          Open diagram
        </Button>
      </div>
      <ProseCodeBlock language={language}>{text}</ProseCodeBlock>
    </div>
  );
}
