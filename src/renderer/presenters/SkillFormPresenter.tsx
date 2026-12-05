import type { KeyboardEvent, Ref } from 'react';
import {
  Button,
  InlineInput,
  Segmented,
  Text,
  TextField,
  type IconName,
  type SegmentedOption,
} from '../primitives';
import { RuleEditorSectionPresenter } from './RuleEditorSectionPresenter';
import styles from './SkillFormPresenter.module.css';

interface SkillFormPresenterProps<S extends string> {
  name: string;
  nameRef?: Ref<HTMLInputElement>;
  onNameChange: (name: string) => void;
  icon: IconName;
  /** The icon's name, on its pick button. */
  iconLabel: string;
  iconOpen: boolean;
  iconButtonRef: Ref<HTMLButtonElement>;
  onOpenIcon: () => void;
  scope: S;
  scopes: readonly SegmentedOption<S>[];
  onScopeChange: (scope: S) => void;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  /** Where the result goes, as the picker shows it. */
  target: string;
  /** A line under the picker (what a general skill can do). */
  targetNote?: string;
  targetOpen: boolean;
  targetButtonRef: Ref<HTMLButtonElement>;
  onOpenTarget: () => void;
}

/**
 * A skill's editor: its name, then Icon, Runs on, Instructions and Result,
 * each a section like the rule editor's. What it reads is Relay's to
 * decide (docs/assistant.md › Skills), never a choice here.
 */
export function SkillFormPresenter<S extends string>({
  name,
  nameRef,
  onNameChange,
  icon,
  iconLabel,
  iconOpen,
  iconButtonRef,
  onOpenIcon,
  scope,
  scopes,
  onScopeChange,
  prompt,
  onPromptChange,
  target,
  targetNote,
  targetOpen,
  targetButtonRef,
  onOpenTarget,
}: SkillFormPresenterProps<S>) {
  return (
    <>
      <InlineInput
        testId="skill-form-name"
        variant="title"
        label="Skill name"
        inputRef={nameRef}
        value={name}
        placeholder="Untitled skill"
        onChange={onNameChange}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <RuleEditorSectionPresenter title="Icon">
        <span className={styles.start}>
          <Button
            testId="skill-form-icon"
            variant="pick"
            size="control"
            lead={icon}
            label={`Icon: ${iconLabel}`}
            expanded={iconOpen}
            buttonRef={iconButtonRef}
            onClick={onOpenIcon}
          >
            {iconLabel}
          </Button>
        </span>
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Runs on">
        <span className={styles.start}>
          <Segmented
            testId="skill-form-scope"
            label="Runs on"
            options={scopes}
            value={scope}
            onChange={onScopeChange}
          />
        </span>
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Instructions">
        <TextField
          testId="skill-form-prompt"
          label="What the Assistant is asked to do (Markdown)"
          value={prompt}
          placeholder="Write release notes for this issue, in plain words…"
          multiline
          rows={8}
          onChange={onPromptChange}
        />
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Result">
        <span className={styles.start}>
          <Button
            testId="skill-form-target"
            variant="pick"
            size="control"
            expanded={targetOpen}
            buttonRef={targetButtonRef}
            onClick={onOpenTarget}
          >
            {target}
          </Button>
        </span>
        {targetNote && (
          <Text testId="skill-form-target-note" variant="detailMuted">
            {targetNote}
          </Text>
        )}
      </RuleEditorSectionPresenter>
    </>
  );
}
