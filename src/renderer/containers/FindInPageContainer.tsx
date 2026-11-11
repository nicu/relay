import type { KeyboardEvent } from 'react';
import { bindingLabel } from '../../shared/keymap';
import { runCommand } from '../hooks/useCommands';
import { useFindInPage } from '../hooks/useFindInPage';
import { usePlatform } from '../hooks/usePlatform';
import { FindBarPresenter } from '../presenters/FindBarPresenter';

/**
 * Find in page (⌘F): handles the find commands for the window, and draws
 * the bar while it's open. ↵ and ⇧↵ step, Esc closes.
 */
export function FindInPageContainer() {
  const find = useFindInPage();
  const { platform, shortcutFor } = usePlatform();
  if (!find.open) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void runCommand(
        event.shiftKey ? 'page.findPrevious' : 'page.findNext',
        undefined,
      );
    } else if (event.key === 'Escape') {
      event.preventDefault();
      void runCommand('page.closeFind', undefined);
    }
  };

  return (
    <FindBarPresenter
      inputRef={find.inputRef}
      query={find.query}
      onQueryChange={find.setQuery}
      onKeyDown={onKeyDown}
      countLabel={find.countLabel}
      quote={find.quote}
      canStep={find.count > 0}
      onNext={() => void runCommand('page.findNext', undefined)}
      onPrevious={() => void runCommand('page.findPrevious', undefined)}
      onClose={() => void runCommand('page.closeFind', undefined)}
      shortcuts={{
        next: shortcutFor('page.findNext') ?? bindingLabel('Enter', platform),
        previous:
          shortcutFor('page.findPrevious') ??
          bindingLabel('Shift+Enter', platform),
        close: bindingLabel('Escape', platform),
      }}
    />
  );
}
