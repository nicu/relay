import type { RuleEntry } from '../../shared/data/rules';
import { isEventRule, type Rule } from '../../shared/rules/model';
import { WHEN_CHOICES } from '../../shared/rules/text';
import { useRuleForm } from '../hooks/useRuleForm';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { RuleEditorSectionPresenter } from '../presenters/RuleEditorSectionPresenter';
import { RuleOptionsPresenter } from '../presenters/RuleOptionsPresenter';
import { RuleWhenPresenter } from '../presenters/RuleWhenPresenter';
import { InlineInput, Notice } from '../primitives';
import { whenDays } from '../view-models/ruleForm';
import { RuleActionContainer } from './RuleActionContainer';
import { RuleConditionBlockContainer } from './RuleConditionBlockContainer';
import { RuleHeadsUpContainer } from './RuleHeadsUpContainer';

/**
 * The rule editor's body: name, When, What happened / On issues where (or
 * If), Then, Options and Heads-up, over `rule`. Every change goes to
 * `onChange`; it saves nothing. The right panel keeps it as a draft until
 * Save (`RuleEditorContainer`), as Rule from an event does until Create
 * (`RuleFromEventContainer`).
 */
export function RuleFormContainer({
  rule,
  all,
  focusName = 0,
  focusEmpty = false,
  onChange,
}: {
  rule: Rule;
  /** Every rule, for pickers and "also change it in N other rules". */
  all: RuleEntry[];
  /** Bumped to focus and select the name (↵ in the list). */
  focusName?: number;
  /**
   * In a dialog: the first value left to pick takes focus as it opens
   * ("Notify me when…"'s Status moved to).
   */
  focusEmpty?: boolean;
  /** `typing`: a keystroke in a text field (the panel saves after a pause). */
  onChange: (rule: Rule, typing: boolean) => void;
}) {
  const form = useRuleForm({ rule, all, focusName, focusEmpty, onChange });
  const { draft, edit, when, actions } = form;
  const slot = draft.when.kind === 'summary' ? draft.when : null;
  const choice = WHEN_CHOICES[draft.when.kind];
  const eventRule = isEventRule(draft);
  return (
    <>
      {draft.problem && (
        <Notice icon="warning" tone="warning">
          {draft.problem}
        </Notice>
      )}
      <InlineInput
        variant="title"
        label="Rule name"
        inputRef={form.nameRef}
        value={draft.name}
        placeholder="Untitled rule"
        onChange={(name) => edit((r) => ({ ...r, name }), true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <RuleEditorSectionPresenter title="When">
        <RuleWhenPresenter
          label={choice.label}
          description={choice.description}
          open={false}
          onOpen={when.openMenu}
          slot={slot && { days: whenDays(slot.days), at: slot.at }}
          onDayToggle={when.toggleDay}
          onTimeChange={when.setTime}
        />
      </RuleEditorSectionPresenter>
      {eventRule && (
        <RuleConditionBlockContainer
          form={form}
          block="event"
          title="What happened"
        />
      )}
      <RuleConditionBlockContainer
        form={form}
        block="if"
        title={eventRule ? 'On issues where' : 'If'}
      />
      <RuleEditorSectionPresenter
        title="Then"
        addLabel="Add action"
        onAdd={actions.add}
      >
        {draft.then.map((action, index) => (
          <RuleActionContainer
            key={index}
            form={form}
            action={action}
            index={index}
          />
        ))}
      </RuleEditorSectionPresenter>
      {eventRule && (
        <RuleEditorSectionPresenter title="Options">
          <RuleOptionsPresenter
            options={draft.options}
            onChange={(options) => edit((r) => ({ ...r, options }))}
          />
        </RuleEditorSectionPresenter>
      )}
      <RuleHeadsUpContainer
        draft={draft}
        all={all}
        onStopOthers={() =>
          edit((r) => ({
            ...r,
            options: { ...r.options, stopOnMatch: true },
          }))
        }
      />
      {when.switching && (
        <ConfirmPresenter
          title={`Switch to “${WHEN_CHOICES[when.switching.kind].label}”?`}
          detail={`Switching drops: ${when.switching.drops.join(', ')}.`}
          confirmLabel="Switch"
          onConfirm={when.confirmSwitch}
          onCancel={when.cancelSwitch}
        />
      )}
    </>
  );
}
