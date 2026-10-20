import type { Ref } from 'react';
import {
  Chip,
  GhostButton,
  PropChip,
  Text,
  type IconName,
} from '../primitives';
import styles from './ConversationContextPresenter.module.css';

export interface RecipeButtonView {
  id: string;
  name: string;
  icon: IconName;
}

interface ConversationContextPresenterProps {
  /** An issue's conversation: what it gives the model, each a toggle. */
  parts?: { id: string; label: string; on: boolean }[];
  onTogglePart?: (id: string) => void;
  /** A general conversation: what it's about ("Epic PAY-3", "My work"). */
  scope?: string;
  /** The Repositories checklist's button: "Auto", a name, "2 repositories". */
  repos: string;
  reposOpen: boolean;
  reposRef: Ref<HTMLButtonElement>;
  onRepos: () => void;
  /** Recipes to run here, once the conversation has started. */
  recipes?: RecipeButtonView[];
  onRecipe?: (id: string) => void;
}

/**
 * Over a conversation: its context chips (or its scope), the Repositories
 * picker, and the recipes to run in it.
 */
export function ConversationContextPresenter({
  parts,
  onTogglePart,
  scope,
  repos,
  reposOpen,
  reposRef,
  onRepos,
  recipes,
  onRecipe,
}: ConversationContextPresenterProps) {
  return (
    <div className={styles.context}>
      <div className={styles.row} role="group" aria-label="Context">
        {scope && <PropChip title="Scope">{scope}</PropChip>}
        {parts?.map((part) => (
          <Chip
            key={part.id}
            selected={part.on}
            onToggle={() => onTogglePart?.(part.id)}
          >
            {part.label}
          </Chip>
        ))}
        <GhostButton
          icon="branch"
          label={`Repositories: ${repos}`}
          popup="dialog"
          pressed={reposOpen}
          buttonRef={reposRef}
          onClick={onRepos}
        />
      </div>
      {recipes && recipes.length > 0 && (
        <div className={styles.row} role="group" aria-label="Recipes">
          <Text variant="detailMuted">Run</Text>
          {recipes.map((recipe) => (
            <GhostButton
              key={recipe.id}
              icon={recipe.icon}
              label={recipe.name}
              onClick={() => onRecipe?.(recipe.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
