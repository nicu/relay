import { useQuickOpen } from '../hooks/useQuickOpen';
import { QuickOpenPresenter } from '../presenters/QuickOpenPresenter';

/**
 * ⌘P Go to issue: recently opened issues first, each marked open or pinned,
 * then My work; typing searches stored issues as ⌘K does (operators,
 * completed as they're typed, and where else each matched), then Jira. A
 * number alone offers that issue in your project first (2318 → ONE-2318),
 * then the issues it numbers elsewhere and the text holding it.
 * Pills under the field add operators without typing them: where the
 * words match, who (what was typed, else the people menu) and which
 * issues. Tab steps into them (← → move, ↵ or Space toggles, ⌫ takes one
 * off, ↓ Tab or Esc back to the results, typing back to the field); ⌫ in
 * an empty field takes the last one off.
 */
export function QuickOpenContainer({
  standalone = false,
}: {
  /**
   * In the spotlight's window (⌥Space from anywhere): always shown, reset
   * as the window shows; closing hides the window, and a picked issue
   * shows in the main window.
   */
  standalone?: boolean;
} = {}) {
  const { open, ...quickOpen } = useQuickOpen(standalone);
  if (!open) return null;
  return <QuickOpenPresenter {...quickOpen} listId="quick-open-list" />;
}
