import { SCOPE_KINDS, type ScopeKind } from '../../shared/conversations';
import {
  Button,
  Dialog,
  Segmented,
  TextField,
  type SegmentedOption,
} from '../primitives';
import styles from './NewConversationPresenter.module.css';

const SCOPES: SegmentedOption<ScopeKind>[] = (
  Object.keys(SCOPE_KINDS) as ScopeKind[]
).map((value) => ({ value, label: SCOPE_KINDS[value] }));

/** The scope's own field: what it asks for, and an example. */
const VALUE_FIELDS: Partial<
  Record<ScopeKind, { label: string; placeholder: string; mono?: boolean }>
> = {
  sprint: { label: 'Sprint', placeholder: 'The current one, or a name' },
  epic: { label: 'Epic', placeholder: 'PAY-12', mono: true },
  issues: { label: 'Issues', placeholder: 'PAY-12, PAY-14', mono: true },
  jql: {
    label: 'JQL',
    placeholder: 'project = PAY AND updated >= -7d',
    mono: true,
  },
};

interface NewConversationPresenterProps {
  kind: ScopeKind;
  onKindChange: (kind: ScopeKind) => void;
  value: string;
  onValueChange: (value: string) => void;
  question: string;
  onQuestionChange: (question: string) => void;
  /** Set while the scope isn't complete (no epic key yet). */
  invalid: boolean;
  onStart: () => void;
  onCancel: () => void;
}

/** A general conversation: what it's about, and the first question. */
export function NewConversationPresenter({
  kind,
  onKindChange,
  value,
  onValueChange,
  question,
  onQuestionChange,
  invalid,
  onStart,
  onCancel,
}: NewConversationPresenterProps) {
  const field = VALUE_FIELDS[kind];
  return (
    <Dialog
      title="New conversation"
      onDismiss={onCancel}
      footer={
        <>
          <Button variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" disabled={invalid} onClick={onStart}>
            Start
          </Button>
        </>
      }
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid) onStart();
        }}
      >
        <Segmented
          label="About"
          options={SCOPES}
          value={kind}
          fill
          onChange={onKindChange}
        />
        {field && (
          <TextField
            key={kind}
            label={field.label}
            value={value}
            placeholder={field.placeholder}
            mono={field.mono}
            autoFocus
            onChange={onValueChange}
          />
        )}
        <TextField
          label="Ask"
          value={question}
          placeholder="What moved in my epics this week?"
          autoFocus={!field}
          onChange={onQuestionChange}
        />
        {/* Enter in a field starts it. */}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
