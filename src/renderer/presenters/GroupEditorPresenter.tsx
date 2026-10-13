import type { EpicTone } from '../../shared/workflow';
import { ColorDot, Popover, TextField } from '../primitives';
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
  name,
  tone,
  onNameChange,
  onToneChange,
  onDone,
}: {
  name: string;
  tone: EpicTone;
  onNameChange: (name: string) => void;
  onToneChange: (tone: EpicTone) => void;
  /** Enter or Esc. */
  onDone: () => void;
}) {
  return (
    <Popover label="Tab group">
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
          label="Name"
          value={name}
          onChange={onNameChange}
          autoFocus
        />
        <div className={styles.colors} role="radiogroup" aria-label="Colour">
          {TONES.map((option) => (
            <ColorDot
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
