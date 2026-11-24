import type { Skill } from '../../shared/skills';
import { runCommand } from '../hooks/useCommands';
import type { SkillsPage } from '../hooks/useSkillsPage';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { SkillRowPresenter } from '../presenters/SkillRowPresenter';
import { skillRowView } from '../view-models/skillsPage';
import { EntityListContainer } from './EntityListContainer';

/** The Skills page's list, on the list pages' container. */
export function SkillsListContainer({ page }: { page: SkillsPage }) {
  const { skills, all } = page;
  return (
    <EntityListContainer<Skill>
      page={page}
      read={{
        status: skills.status,
        error: skills.error,
        loaded: !!skills.data,
      }}
      noun="skills"
      label="Skills"
      rowToken="--entry-row-min-h"
      measure
      getKey={(skill) => skill.id}
      getLabel={(skill) => skill.name}
      empty={
        <MessagePresenter
          title={all.length === 0 ? 'No skills yet' : 'No skills here'}
          detail={
            all.length === 0
              ? 'Create a skill with New skill, import some, or put the defaults back.'
              : 'Pick another filter to see the rest.'
          }
          action={
            all.length === 0
              ? {
                  label: 'Restore defaults',
                  onClick: () =>
                    void runCommand('skills.restoreDefaults', undefined),
                }
              : undefined
          }
        />
      }
      renderItem={(skill, state) => (
        <SkillRowPresenter
          {...skillRowView(skill)}
          selected={state.selected}
          focused={state.focused}
          {...page.rowProps(skill.id)}
        />
      )}
    />
  );
}
