import type { Ref } from 'react';
import { ScopeChip } from '../primitives';

/**
 * The ask box's row of chips: `/`, the menu of what to add (skills,
 * people, issues), as typing `/` opens it.
 */
export function ConversationScopeChipsPresenter({
  add,
}: {
  add: {
    onClick: () => void;
    buttonRef: Ref<HTMLButtonElement>;
    open: boolean;
  };
}) {
  return (
    <ScopeChip
      testId="composer-add"
      mono
      popup="menu"
      pressed={add.open}
      buttonRef={add.buttonRef}
      title="Add a skill, person or issue (/)"
      onClick={add.onClick}
    >
      /
    </ScopeChip>
  );
}
