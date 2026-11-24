import type { Ref } from 'react';
import { Chip } from '../primitives';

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
    <Chip
      testId="composer-add"
      size="lg"
      mono
      popup="menu"
      pressed={add.open}
      buttonRef={add.buttonRef}
      title="Add a skill, person or issue (/)"
      onClick={add.onClick}
    >
      /
    </Chip>
  );
}
