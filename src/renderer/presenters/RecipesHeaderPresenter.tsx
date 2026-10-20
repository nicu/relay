import type { Ref } from 'react';
import {
  GhostButton,
  HeaderBar,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';

export type RecipesFilter = 'all' | 'issue' | 'general';

export const RECIPES_FILTERS: SegmentedOption<RecipesFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'issue', label: 'Issue' },
  { value: 'general', label: 'General' },
];

interface RecipesHeaderPresenterProps {
  count: number;
  filter: RecipesFilter;
  onFilterChange: (filter: RecipesFilter) => void;
  onNewRecipe: () => void;
  newRecipeShortcut?: string;
  /** The Recipes menu: import, export, defaults. */
  menuOpen: boolean;
  menuButtonRef: Ref<HTMLButtonElement>;
  onOpenMenu: () => void;
}

/** `Recipes 3` … `+ New recipe` `Recipes` `All | Issue | General`, like Flow's. */
export function RecipesHeaderPresenter({
  count,
  filter,
  onFilterChange,
  onNewRecipe,
  newRecipeShortcut,
  menuOpen,
  menuButtonRef,
  onOpenMenu,
}: RecipesHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          <GhostButton
            icon="plus"
            label="New recipe"
            shortcut={newRecipeShortcut}
            onClick={onNewRecipe}
          />
          <GhostButton
            icon="sliders"
            label="Recipes"
            popup="menu"
            pressed={menuOpen}
            buttonRef={menuButtonRef}
            onClick={onOpenMenu}
          />
          <Segmented
            label="Show recipes"
            options={RECIPES_FILTERS}
            value={filter}
            onChange={onFilterChange}
          />
        </>
      }
    >
      <Text variant="viewTitle" as="h1">
        Recipes
      </Text>
      <Text variant="count">{count}</Text>
    </HeaderBar>
  );
}
