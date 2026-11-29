-- Recipes are now skills (docs/skills.md): the tables and the column that
-- names the skill a message ran follow the new name. The rows don't change.
ALTER TABLE recipes RENAME TO skills;
ALTER TABLE recipe_defaults_removed RENAME TO skill_defaults_removed;
ALTER TABLE conversation_messages RENAME COLUMN recipe_id TO skill_id;
