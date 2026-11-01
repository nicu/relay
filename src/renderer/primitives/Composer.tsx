import type {
  DragEvent as ReactDragEvent,
  MouseEvent,
  ReactNode,
  Ref,
} from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Composer.module.css';

// A press anywhere in the box but its controls (the hint, the padding, the
// empty space under a short draft) puts the caret in the editor.
const focusEditor = (event: MouseEvent<HTMLDivElement>) => {
  if (
    (event.target as Element).closest(
      'button, a, input, [contenteditable="true"]',
    )
  )
    return;
  const editable = event.currentTarget.querySelector<HTMLElement>(
    '[contenteditable="true"]',
  );
  if (!editable) return;
  event.preventDefault();
  editable.focus();
};

// Files dropped anywhere in the box but the editor (the padding, the empty
// space under a short draft, the button row) go into the editor too, at
// the nearest place in its text, so they stay with what's written instead
// of falling through to what's around the box (the issue panel attaches
// them to the issue). An editor that takes no files leaves them be.
const dropInEditor = (event: ReactDragEvent<HTMLDivElement>) => {
  if (event.defaultPrevented || !event.dataTransfer.types.includes('Files'))
    return;
  const editable = event.currentTarget.querySelector<HTMLElement>(
    '[contenteditable="true"]',
  );
  if (!editable || editable.contains(event.target as Node)) return;
  const box = editable.getBoundingClientRect();
  const within = (value: number, from: number, to: number) =>
    Math.min(Math.max(value, from + 1), to - 1);
  const forwarded = new DragEvent('drop', {
    cancelable: true,
    dataTransfer: event.dataTransfer,
    clientX: within(event.clientX, box.left, box.right),
    clientY: within(event.clientY, box.top, box.bottom),
  });
  editable.dispatchEvent(forwarded);
  if (forwarded.defaultPrevented) event.preventDefault();
};

/**
 * The comment box docked under a panel: the editor (a `RichTextEditor`,
 * `composer` variant) over a row of buttons (secondary ones first, the
 * primary one at the end). `docked={false}`: the box alone, with no dock
 * line or padding (the Assistant page's centred ask box). A `resize`
 * handle sits on the dock line; `inputHeight` then fixes the editor's height.
 */
export function Composer({
  testId,
  editor,
  disabled,
  title,
  actions,
  primary,
  docked = true,
  resize,
  inputHeight,
  inputRef,
}: {
  testId?: TestId;
  editor: ReactNode;
  docked?: boolean;
  disabled?: boolean;
  /** Tooltip over the whole box (why it's disabled). */
  title?: string;
  /** Secondary buttons, at the start of the row. */
  actions?: ReactNode;
  /** The main button, at the end of the row. */
  primary: ReactNode;
  /** A `ResizeHandle` (horizontal) on the dock's top edge. */
  resize?: ReactNode;
  /** Set once resized: the editor's height, in place of growing with its text. */
  inputHeight?: number | null;
  inputRef?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      {...testAttrs(testId, 'composer')}
      className={docked ? styles.dock : styles.free}
    >
      {resize}
      <div
        className={disabled ? `${styles.box} ${styles.disabled}` : styles.box}
        title={title}
        onMouseDown={focusEditor}
        onDrop={dropInEditor}
      >
        <div
          ref={inputRef}
          className={
            inputHeight == null
              ? styles.input
              : `${styles.input} ${styles.sized}`
          }
          style={inputHeight == null ? undefined : { height: inputHeight }}
        >
          {editor}
        </div>
        <div className={styles.row}>
          {actions}
          <span className={styles.spacer} />
          {primary}
        </div>
      </div>
    </div>
  );
}
