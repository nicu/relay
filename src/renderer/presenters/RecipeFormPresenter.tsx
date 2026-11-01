import type { KeyboardEvent, Ref } from 'react';
import {
  Button,
  Checkbox,
  InlineInput,
  Segmented,
  Text,
  TextField,
  type SegmentedOption,
} from '../primitives';
import { RuleEditorSectionPresenter } from './RuleEditorSectionPresenter';
import styles from './RecipeFormPresenter.module.css';

export interface RecipeReadView<R extends string> {
  value: R;
  label: string;
  checked: boolean;
}

interface RecipeFormPresenterProps<
  I extends string,
  R extends string,
  S extends string,
> {
  name: string;
  nameRef?: Ref<HTMLInputElement>;
  onNameChange: (name: string) => void;
  icon: I;
  icons: readonly SegmentedOption<I>[];
  onIconChange: (icon: I) => void;
  scope: S;
  scopes: readonly SegmentedOption<S>[];
  onScopeChange: (scope: S) => void;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  reads: RecipeReadView<R>[];
  onReadToggle: (read: R) => void;
  /**
   * Needs code: hidden from quick actions while no repository is linked,
   * marked in Settings › Assistant. Only for a recipe on one issue.
   */
  needsCode?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Where the result goes, as the picker shows it. */
  target: string;
  /** A line under the picker (what a general recipe can do). */
  targetNote?: string;
  targetOpen: boolean;
  targetButtonRef: Ref<HTMLButtonElement>;
  onOpenTarget: () => void;
}

/**
 * A recipe's editor: its name, then Icon, Runs on, Instructions, Reads and
 * Result, each a section like the rule editor's.
 */
export function RecipeFormPresenter<
  I extends string,
  R extends string,
  S extends string,
>({
  name,
  nameRef,
  onNameChange,
  icon,
  icons,
  onIconChange,
  scope,
  scopes,
  onScopeChange,
  prompt,
  onPromptChange,
  reads,
  onReadToggle,
  needsCode,
  target,
  targetNote,
  targetOpen,
  targetButtonRef,
  onOpenTarget,
}: RecipeFormPresenterProps<I, R, S>) {
  return (
    <>
      <InlineInput
        testId="recipe-form-name"
        variant="title"
        label="Recipe name"
        inputRef={nameRef}
        value={name}
        placeholder="Untitled recipe"
        onChange={onNameChange}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <RuleEditorSectionPresenter title="Icon">
        <span className={styles.icons}>
          <Segmented
            testId="recipe-form-icon"
            label="Icon"
            options={icons}
            value={icon}
            onChange={onIconChange}
          />
        </span>
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Runs on">
        <span className={styles.start}>
          <Segmented
            testId="recipe-form-scope"
            label="Runs on"
            options={scopes}
            value={scope}
            onChange={onScopeChange}
          />
        </span>
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Instructions">
        <TextField
          testId="recipe-form-prompt"
          label="What the Assistant is asked to do (Markdown)"
          value={prompt}
          placeholder="Write release notes for this issue, in plain words…"
          multiline
          rows={8}
          onChange={onPromptChange}
        />
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Reads">
        <span className={styles.reads}>
          {reads.map((read) => (
            <Checkbox
              testId={{ id: 'recipe-form-read', 'data-read': read.value }}
              key={read.value}
              checked={read.checked}
              onChange={() => onReadToggle(read.value)}
            >
              {read.label}
            </Checkbox>
          ))}
        </span>
        {needsCode && (
          <>
            <span className={styles.start}>
              <Checkbox
                testId="recipe-form-needs-code"
                checked={needsCode.checked}
                onChange={needsCode.onChange}
              >
                Needs code
              </Checkbox>
            </span>
            <Text testId="recipe-form-needs-code-note" variant="detailMuted">
              Only offered as a quick action while a repository is linked.
            </Text>
          </>
        )}
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Result">
        <span className={styles.start}>
          <Button
            testId="recipe-form-target"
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
          <Text testId="recipe-form-target-note" variant="detailMuted">
            {targetNote}
          </Text>
        )}
      </RuleEditorSectionPresenter>
    </>
  );
}
