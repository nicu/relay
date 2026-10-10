import type { Ref } from 'react';
import { Menu, MenuHeading, MenuItem } from '../primitives';

export interface SnoozeOption {
  id: string;
  label: string;
  meta?: string;
  onSelect: () => void;
}

interface SnoozeMenuPresenterProps {
  /** `Snooze ONE-2318 until`, or `Snooze 3 items until`. */
  title: string;
  /** Later today, Tomorrow, Monday, Next sprint. */
  times: SnoozeOption[];
  /** "Until Ana comments", ...: pass none unless there is exactly one target. */
  conditions: SnoozeOption[];
  menuRef?: Ref<HTMLDivElement>;
}

/**
 * The snooze menu shared by the detail header, the bulk bar and the H key:
 * times, then "Or until something changes". Where it opens (under a button,
 * or upwards from the bulk bar) is the anchor's job.
 */
export function SnoozeMenuPresenter({
  title,
  times,
  conditions,
  menuRef,
}: SnoozeMenuPresenterProps) {
  return (
    <Menu label={title} menuRef={menuRef}>
      <MenuHeading>{title}</MenuHeading>
      {times.map((option) => (
        <MenuItem
          key={option.id}
          label={option.label}
          meta={option.meta}
          onSelect={option.onSelect}
        />
      ))}
      {conditions.length > 0 && (
        <>
          <MenuHeading divided>Or until something changes</MenuHeading>
          {conditions.map((option) => (
            <MenuItem
              key={option.id}
              label={option.label}
              onSelect={option.onSelect}
            />
          ))}
        </>
      )}
    </Menu>
  );
}
