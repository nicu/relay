import type { KeyboardEvent } from 'react';

/**
 * An editor panel's `onKeyDown`: ⌘⌫ in a text field deletes text, not the
 * item open in it (`automation.delete { kind: 'rule' }`, `automation.delete { kind: 'skill' }`).
 */
export function keepDeleteInTextFields(event: KeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  const editing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
  if (
    editing &&
    (event.metaKey || event.ctrlKey) &&
    event.key === 'Backspace'
  ) {
    event.stopPropagation();
  }
}
