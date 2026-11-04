import type { Ref } from 'react';
import {
  Button,
  Dialog,
  FormField,
  PropChip,
  Segmented,
  Text,
  TextField,
} from '../primitives';
import styles from './RecordAnswerPresenter.module.css';

export type RecordedStatus = 'shipped' | 'planned' | 'rejected';

const STATUSES = [
  { value: 'shipped', label: 'Shipped' },
  { value: 'planned', label: 'Planned' },
  { value: 'rejected', label: 'Rejected' },
] as const;

/**
 * Record an answer (docs/plans/product-knowledge.md §4.6): what the answer
 * is, who or what it rests on, its concepts and its status. Shown as
 * recorded, it answers the next person who asks.
 */
export function RecordAnswerPresenter({
  question,
  text,
  source,
  concepts,
  status,
  addButtonRef,
  canRecord,
  onText,
  onSource,
  onRemoveConcept,
  onAddConcept,
  onStatus,
  onRecord,
  onCancel,
}: {
  question: string;
  text: string;
  source: string;
  concepts: { id: string; name: string }[];
  status: RecordedStatus;
  addButtonRef?: Ref<HTMLButtonElement>;
  canRecord: boolean;
  onText: (text: string) => void;
  onSource: (source: string) => void;
  onRemoveConcept: (id: string) => void;
  onAddConcept: () => void;
  onStatus: (status: RecordedStatus) => void;
  onRecord: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      testId="record-answer"
      title="Record an answer"
      onDismiss={onCancel}
      footer={
        <>
          <Button testId="record-answer-cancel" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            testId="record-answer-save"
            variant="primary"
            disabled={!canRecord}
            onClick={onRecord}
          >
            Record
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <Text testId="record-answer-question" variant="detailMuted">
          {question}
        </Text>
        <TextField
          testId="record-answer-text"
          label="Answer"
          value={text}
          onChange={onText}
          placeholder="Only the payment receipt; no separate email."
          multiline
          rows={3}
          autoFocus
        />
        <TextField
          testId="record-answer-source"
          label="Source"
          value={source}
          onChange={onSource}
          placeholder="Sofia confirmed in Teams, Nov 4"
        />
        <FormField testId="record-answer-concepts" label="Concepts">
          <span className={styles.chips}>
            {concepts.map((concept) => (
              <PropChip
                key={concept.id}
                testId={{
                  id: 'record-answer-concept',
                  'data-concept': concept.id,
                }}
                icon="book"
                onRemove={() => onRemoveConcept(concept.id)}
                removeLabel={`Remove ${concept.name}`}
              >
                {concept.name}
              </PropChip>
            ))}
            <Button
              testId="record-answer-add-concept"
              size="xs"
              variant="flat"
              lead="plus"
              buttonRef={addButtonRef}
              onClick={onAddConcept}
            >
              Add concept
            </Button>
          </span>
        </FormField>
        <FormField testId="record-answer-status" label="Status">
          <Segmented
            testId="record-answer-status-switch"
            label="Status"
            options={STATUSES}
            value={status}
            onChange={onStatus}
          />
        </FormField>
      </div>
    </Dialog>
  );
}
