import type { DragEvent, KeyboardEvent, MouseEvent, Ref } from 'react';
import { Checkbox, InlineInput, TextField } from '../primitives';
import type { PlaybookStepView } from '../view-models/playbooksPage';
import { RuleActionRowPresenter } from './RuleActionRowPresenter';
import { RuleEditorSectionPresenter } from './RuleEditorSectionPresenter';
import styles from './PlaybookFormPresenter.module.css';

/** A step's drag handlers, as `useDragReorder` gives them. */
export interface StepDrag {
  drop: 'before' | 'after' | null;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

/** A git event that may offer this playbook, ticked while it does. */
export interface PlaybookTriggerView {
  id: string;
  label: string;
  checked: boolean;
}

/**
 * A playbook's editor (docs/plans/playbooks.md › Playbooks): its name, what
 * it's for, and its steps, each a rule-action row (`[icon] What ⌄ | value ·
 * when · optional ×`), dragged to reorder, a comment's text under its row.
 */
export function PlaybookFormPresenter({
  name,
  nameRef,
  onNameChange,
  description,
  onDescriptionChange,
  steps,
  stepDrag,
  onAddStep,
  onKind,
  onOpenStep,
  onRemoveStep,
  onTextChange,
  triggers,
  onToggleTrigger,
}: {
  name: string;
  nameRef?: Ref<HTMLInputElement>;
  onNameChange: (name: string) => void;
  description: string;
  onDescriptionChange: (description: string) => void;
  steps: PlaybookStepView[];
  stepDrag: (id: string) => StepDrag;
  onAddStep: (event: MouseEvent<HTMLElement>) => void;
  onKind: (id: string, event: MouseEvent<HTMLElement>) => void;
  onOpenStep: (id: string, event: MouseEvent<HTMLElement>) => void;
  onRemoveStep: (id: string) => void;
  onTextChange: (id: string, text: string) => void;
  /** Offered by git (docs/plans/playbooks.md › Triggers): saved at once. */
  triggers: PlaybookTriggerView[];
  onToggleTrigger: (id: string) => void;
}) {
  return (
    <>
      <InlineInput
        testId="playbook-form-name"
        variant="title"
        label="Playbook name"
        inputRef={nameRef}
        value={name}
        placeholder="Untitled playbook"
        onChange={onNameChange}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <RuleEditorSectionPresenter title="What it’s for">
        <TextField
          testId="playbook-form-description"
          label="A line about it, in the list and the run menu"
          value={description}
          placeholder="Move it on, take it, and time it."
          onChange={onDescriptionChange}
        />
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter
        title="Steps"
        addLabel="Add step"
        onAdd={onAddStep}
        empty="No steps yet: add what it does, in order."
      >
        {steps.map((step) => {
          const drag = stepDrag(step.id);
          return (
            <span key={step.id} className={styles.step}>
              <RuleActionRowPresenter
                icon={step.icon}
                tone={step.tone}
                label={step.label}
                summary={step.summary}
                open={false}
                onKind={(event) => onKind(step.id, event)}
                onOpen={(event) => onOpenStep(step.id, event)}
                onRemove={() => onRemoveStep(step.id)}
                dropBefore={drag.drop === 'before'}
                onDragStart={drag.onDragStart}
                onDragOver={drag.onDragOver}
                onDragLeave={drag.onDragLeave}
                onDrop={drag.onDrop}
                onDragEnd={drag.onDragEnd}
              />
              {step.text !== undefined && (
                <TextField
                  testId={{
                    id: 'playbook-form-comment',
                    'data-step-id': step.id,
                  }}
                  label="The comment ({key} and {summary} filled in)"
                  value={step.text}
                  placeholder="Picked up {key}: on it."
                  multiline
                  rows={3}
                  onChange={(text) => onTextChange(step.id, text)}
                />
              )}
            </span>
          );
        })}
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Offered when">
        {triggers.map((trigger) => (
          <Checkbox
            key={trigger.id}
            testId={{
              id: 'playbook-form-trigger',
              'data-trigger': trigger.id,
            }}
            checked={trigger.checked}
            onChange={() => onToggleTrigger(trigger.id)}
          >
            {trigger.label}
          </Checkbox>
        ))}
      </RuleEditorSectionPresenter>
    </>
  );
}
