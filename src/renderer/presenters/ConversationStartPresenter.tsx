import { Button, GhostButton, Text } from '../primitives';
import type { RecipeButtonView } from './ConversationContextPresenter';
import styles from './ConversationStartPresenter.module.css';

interface ConversationStartPresenterProps {
  title: string;
  detail: string;
  /** Quick starts: the recipes that fit (an issue's, or general ones). */
  recipes: RecipeButtonView[];
  onRecipe: (id: string) => void;
  /** Recipes are made and changed on the Recipes page. */
  onEditRecipes: () => void;
}

/** An empty conversation: what it does, and the recipes to start with. */
export function ConversationStartPresenter({
  title,
  detail,
  recipes,
  onRecipe,
  onEditRecipes,
}: ConversationStartPresenterProps) {
  return (
    <div className={styles.start} role="status">
      <Text variant="heading">{title}</Text>
      <Text variant="detailMuted">{detail}</Text>
      {recipes.length > 0 && (
        <div className={styles.recipes} role="group" aria-label="Recipes">
          {recipes.map((recipe) => (
            <GhostButton
              key={recipe.id}
              icon={recipe.icon}
              label={recipe.name}
              onClick={() => onRecipe(recipe.id)}
            />
          ))}
        </div>
      )}
      <Button variant="flat" size="xs" onClick={onEditRecipes}>
        {recipes.length > 0 ? 'Edit recipes…' : 'Add a recipe…'}
      </Button>
    </div>
  );
}
