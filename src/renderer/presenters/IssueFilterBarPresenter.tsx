import type { KeyboardEvent, Ref } from 'react';
import type { Person } from '../../shared/data/models';
import type { IconName } from '../primitives';
import {
  Avatar,
  ChipFaces,
  FilterBar,
  FilterBarCode,
  FilterBarNote,
  FilterCount,
  GhostButton,
  PropChip,
  SearchField,
} from '../primitives';
import styles from './IssueFilterBarPresenter.module.css';
import {
  IssueViewControlsPresenter,
  type IssueViewControls,
} from './IssueViewControlsPresenter';

/**
 * A filter as a pill, like an issue's labels under its title: `Assignee:
 * You, Ana`, `Status: Construction`. Any of them opens the filter menu.
 */
export interface FilterPillView {
  id: string;
  /** "Assignee: You, Ana". */
  text: string;
  /** Tooltip ("Change the assignee filter"). */
  title: string;
  icon?: IconName;
  /** The people chosen, their faces leading the text. */
  faces?: Person[];
  /** Takes the filter away (×); none for one that lets all through. */
  onRemove?: () => void;
  removeLabel?: string;
}

/** JQL being written in the bar, in place of its pills. */
export interface JqlFieldView {
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
  placeholder: string;
  onRun: () => void;
  onCancel: () => void;
}

/** A line under the bar: what's wrong with its JQL, or what it waits on. */
export interface FilterNoteView {
  tone: 'error' | 'info';
  text: string;
  /** The query, the part that can't be read marked. */
  code?: { text: string; mark?: { start: number; end: number } };
}

interface IssueFilterBarPresenterProps {
  /** The filters in place (the assignee's always where people are filtered). */
  pills: FilterPillView[];
  /** Opens the filter menu under the pill (or `Filter`) clicked. */
  onOpen: (id: string) => void;
  addShortcut?: string;
  /** Something filters: Clear shows. */
  filtering: boolean;
  onClear: () => void;
  /** `5 of 10 issues` while filtering, else `10 issues`. */
  count: string;
  /** The list's Display, sort direction and layout switch, last, by the list. */
  controls?: IssueViewControls;
  /** JQL being written (⌥⌘F): the field takes the pills' place. */
  jqlField?: JqlFieldView;
  note?: FilterNoteView;
}

/**
 * The bar over a view's issues: a pill per filter in place, `Filter` (the
 * menu of every field, each a submenu of its values), Clear while it
 * filters, how many issues show, then the view's controls.
 */
export function IssueFilterBarPresenter({
  pills,
  onOpen,
  addShortcut,
  filtering,
  onClear,
  count,
  controls,
  jqlField,
  note,
}: IssueFilterBarPresenterProps) {
  const noteLine = note && (
    <FilterBarNote testId="issue-filter-bar-note" tone={note.tone}>
      {note.text}
      {note.code && (
        <>
          {' '}
          <FilterBarCode
            testId="issue-filter-bar-note-code"
            text={note.code.text}
            mark={note.code.mark}
          />
        </>
      )}
    </FilterBarNote>
  );
  if (jqlField) {
    return (
      <>
        <FilterBar testId="issue-filter-bar" label="Filter issues">
          <span className={styles.jql}>
            <SearchField
              testId="issue-filter-bar-jql"
              ref={jqlField.inputRef}
              label="JQL"
              placeholder={jqlField.placeholder}
              value={jqlField.value}
              onChange={jqlField.onChange}
              onKeyDown={jqlField.onKeyDown}
              mono
            />
          </span>
          <GhostButton
            testId="issue-filter-bar-jql-run"
            label="Run"
            shortcut="↵"
            onClick={jqlField.onRun}
          />
          <GhostButton
            testId="issue-filter-bar-jql-cancel"
            label="Cancel"
            onClick={jqlField.onCancel}
          />
          <FilterCount testId="issue-filter-bar-count">{count}</FilterCount>
          {controls && <IssueViewControlsPresenter {...controls} />}
        </FilterBar>
        {noteLine}
      </>
    );
  }
  return (
    <>
      <FilterBar testId="issue-filter-bar" label="Filter issues">
        {pills.map((pill) => (
          <PropChip
            testId={{ id: 'issue-filter-bar-pill', 'data-filter-id': pill.id }}
            key={pill.id}
            icon={pill.faces?.length ? undefined : pill.icon}
            avatar={
              pill.faces?.length ? (
                <ChipFaces>
                  {pill.faces.map((face) => (
                    <Avatar
                      testId={{
                        id: 'issue-filter-bar-pill-face',
                        'data-person-id': face.id,
                      }}
                      key={face.id}
                      name={face.name}
                      src={face.avatarUrl}
                      size="xs"
                    />
                  ))}
                </ChipFaces>
              ) : undefined
            }
            title={pill.title}
            onClick={() => onOpen(pill.id)}
            onRemove={pill.onRemove}
            removeLabel={pill.removeLabel}
          >
            {pill.text}
          </PropChip>
        ))}
        <GhostButton
          testId="issue-filter-bar-add"
          icon="filter"
          label="Filter"
          popup="menu"
          shortcut={addShortcut}
          onClick={() => onOpen('add')}
        />
        {filtering && (
          <GhostButton
            testId="issue-filter-bar-clear"
            label="Clear"
            onClick={onClear}
          />
        )}
        <FilterCount testId="issue-filter-bar-count">{count}</FilterCount>
        {controls && <IssueViewControlsPresenter {...controls} />}
      </FilterBar>
      {noteLine}
    </>
  );
}
