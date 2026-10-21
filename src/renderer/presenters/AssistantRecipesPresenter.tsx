import type { Ref } from 'react';
import { ScopeChip, Text } from '../primitives';
import styles from './AssistantRecipesPresenter.module.css';

/**
 * The Recipes strip under the side panel Assistant's toolbar
 * (reference/assistant-current §6): the first recipes of the place as
 * chips (as many as fit on the line), each running at once, then `All…`,
 * the full list as a menu (as `/` in the composer).
 */
export function AssistantRecipesPresenter({
  recipes,
  onRun,
  allRef,
  allOpen,
  onAll,
}: {
  recipes: { id: string; name: string }[];
  onRun: (id: string) => void;
  allRef: Ref<HTMLButtonElement>;
  allOpen: boolean;
  onAll: () => void;
}) {
  return (
    <div className={styles.strip} role="group" aria-label="Recipes">
      <span className={styles.label}>
        <Text variant="detailFaint">Recipes</Text>
      </span>
      <span className={styles.chips}>
        {recipes.map((recipe) => (
          <ScopeChip
            key={recipe.id}
            shape="pill"
            mark="sparkle"
            onClick={() => onRun(recipe.id)}
          >
            {recipe.name}
          </ScopeChip>
        ))}
      </span>
      <ScopeChip
        shape="pill"
        outlined
        popup="menu"
        title="All recipes  /"
        pressed={allOpen}
        buttonRef={allRef}
        onClick={onAll}
      >
        All…
      </ScopeChip>
    </div>
  );
}
