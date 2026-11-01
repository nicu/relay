import type { Ref } from 'react';
import type { EpicTone } from '../../shared/workflow';
import {
  ColorDot,
  Popover,
  TextField,
  type FloatingAnchor,
} from '../primitives';
import styles from './GroupEditorPresenter.module.css';

const TONES: { tone: EpicTone; label: string }[] = [
  { tone: 1, label: 'Pink' },
  { tone: 2, label: 'Teal' },
  { tone: 3, label: 'Violet' },
  { tone: 4, label: 'Yellow' },
  { tone: 5, label: 'Blue' },
  { tone: 6, label: 'Orange' },
];

/** A tab group's name and colour (reference A2's group menu). */
export function GroupEditorPresenter({
  anchor,
  popoverRef,
  name,
  tone,
  onNameChange,
  onToneChange,
  onDone,
}: {
  /** Beside the group's tab row. */
  anchor: FloatingAnchor;
  popoverRef?: Ref<HTMLDivElement>;
  name: string;
  tone: EpicTone;
  onNameChange: (name: string) => void;
  onToneChange: (tone: EpicTone) => void;
  /** Enter or Esc. */
  onDone: () => void;
}) {
  return (
    <Popover
      testId="group-editor"
      label="Tab group"
      anchor={anchor}
      popoverRef={popoverRef}
    >
      <div
        className={styles.editor}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
            onDone();
          }
        }}
      >
        <TextField
          testId="group-editor-name"
          label="Name"
          value={name}
          onChange={onNameChange}
          autoFocus
        />
        <div className={styles.colors} role="radiogroup" aria-label="Colour">
          {TONES.map((option) => (
            <ColorDot
              testId={{ id: 'group-editor-color', 'data-tone': option.tone }}
              key={option.tone}
              tone={option.tone}
              label={option.label}
              selected={option.tone === tone}
              onSelect={() => onToneChange(option.tone)}
            />
          ))}
        </div>
      </div>
    </Popover>
  );
}
