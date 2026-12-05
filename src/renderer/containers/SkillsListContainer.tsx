import type { Skill } from '../../shared/skills';
import type { SkillListRow } from '../../shared/skill-edit';
import { runCommand } from '../hooks/useCommands';
import type { SkillsPage } from '../hooks/useSkillsPage';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { SkillRowPresenter } from '../presenters/SkillRowPresenter';
import { skillRowView } from '../view-models/skillsPage';
import { EntityListContainer } from './EntityListContainer';

/** The Skills page's list, on the list pages' container. */
export function SkillsListContainer({ page }: { page: SkillsPage }) {
  const { skills } = page;
  return (
    <EntityListContainer<Skill, SkillListRow>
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
      getKey={(row) =>
        row.kind === 'skill' ? row.skill.id : 'section:general'
      }
      getLabel={(row) => (row.kind === 'skill' ? row.skill.name : '')}
      empty={
        <MessagePresenter
          title="No skills yet"
          detail="Create a skill with New skill, import some, or put the defaults back."
          action={{
            label: 'Restore defaults',
            onClick: () => void runCommand('skills.restoreDefaults', undefined),
          }}
        />
      }
      renderItem={(row, state) =>
        row.kind === 'section' ? (
          <GroupHeaderPresenter
            title={row.title}
            count={row.count}
            focused={state.focused}
          />
        ) : (
          <SkillRowPresenter
            {...skillRowView(row.skill)}
            selected={state.selected}
            focused={state.focused}
            {...page.rowProps(row.skill.id)}
          />
        )
      }
    />
  );
}
