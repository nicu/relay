import type { KeyboardEvent, Ref } from 'react';
import { Button, Kbd, Note, PropChip, SearchField, Text } from '../primitives';
import type { ReadingChip } from '../view-models/knowledge';
import styles from './AskBoxPresenter.module.css';

/** Ask's question box: ↵ asks. */
export function AskBoxPresenter({
  inputRef,
  question,
  onQuestionChange,
  onKeyDown,
}: {
  inputRef?: Ref<HTMLInputElement>;
  question: string;
  onQuestionChange: (question: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <SearchField
      testId="ask-question"
      ref={inputRef}
      label="Question"
      placeholder="Ask how the product behaves, or should…"
      value={question}
      onChange={onQuestionChange}
      onKeyDown={onKeyDown}
      trailing={<Kbd>↵</Kbd>}
    />
  );
}

/**
 * How Relay read the question, as chips (`Read as  asks how it works
 * concept 3DS  as of today`), each opening its menu to read it another
 * way; and, when a word fits two concepts equally, a one-line chooser: it
 * never guesses.
 */
export function ReadingChipsPresenter({
  chips,
  editShortcut,
  chooser,
  onChip,
}: {
  chips: ReadingChip[];
  editShortcut?: string;
  chooser?: {
    term: string;
    choices: { id: string; name: string }[];
    onChoose: (id: string) => void;
  };
  onChip: (chip: ReadingChip) => void;
}) {
  return (
    <div className={styles.box}>
      <div data-testid="ask-reading" className={styles.reading}>
        <Text testId="ask-reading-label" variant="meta">
          Read as
        </Text>
        {chips.map((chip) => (
          <PropChip
            key={chip.id}
            testId={{ id: 'ask-reading-chip', 'data-chip': chip.id }}
            title={`${chip.label}: read it another way`}
            onClick={() => onChip(chip)}
          >
            <span className={styles.chip}>
              <Text variant="meta">{chip.label}</Text>
              <Text variant="mono">{chip.value}</Text>
            </span>
          </PropChip>
        ))}
        {editShortcut && (
          <span className={styles.edit}>
            <Text testId="ask-reading-edit" variant="age">
              {`Edit ${editShortcut}`}
            </Text>
          </span>
        )}
      </div>
      {chooser && (
        <Note
          testId="ask-chooser"
          icon="info"
          end={
            <span className={styles.choices}>
              {chooser.choices.map((choice) => (
                <Button
                  key={choice.id}
                  testId={{
                    id: 'ask-chooser-choice',
                    'data-concept': choice.id,
                  }}
                  size="xs"
                  variant="default"
                  onClick={() => chooser.onChoose(choice.id)}
                >
                  {choice.name}
                </Button>
              ))}
            </span>
          }
        >
          {`“${chooser.term}” fits more than one concept. Which one?`}
        </Note>
      )}
    </div>
  );
}
