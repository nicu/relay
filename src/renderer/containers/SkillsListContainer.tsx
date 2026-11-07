import type { Skill } from '../../shared/skills';
import { runCommand } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { selectSkill } from '../hooks/useSkillsCursor';
import type { SkillsPage } from '../hooks/useSkillsPage';
import { useTokenPx } from '../hooks/useTokenPx';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { SkillRowPresenter } from '../presenters/SkillRowPresenter';
import { Loader } from '../primitives';
import { skillRowView } from '../view-models/skillsPage';
import { VirtualListContainer } from './VirtualListContainer';

/** The Skills page's list, or what stands in for it while it can't show. */
export function SkillsListContainer({ page }: { page: SkillsPage }) {
  const { skills, all, shown, openId } = page;
  const rowHeight = useTokenPx('--rule-row-min-h');
  const phase = useLoaderVisible(skills.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' && <Loader size="page" label="Loading skills" />;
  }
  if (skills.status === 'error' && !skills.data) {
    return (
      <MessagePresenter
        title="Couldn’t load skills"
        detail={skills.error}
        tone="error"
      />
    );
  }
  return (
    <VirtualListContainer<Skill>
      handleRef={page.listRef}
      items={shown}
      getKey={(skill) => skill.id}
      estimateSize={() => rowHeight}
      measure
      multiple={false}
      label="Skills"
      getLabel={(skill) => skill.name}
      selection={openId ? new Set([openId]) : new Set<string>()}
      onSelectionChange={(next) => {
        const id = [...next][0];
        if (id) selectSkill(id);
      }}
      onActivate={(ids) => ids[0] && selectSkill(ids[0], true)}
      onItemContextMenu={(skill, at) => page.rowMenu(skill, at)}
      onKeyDown={(event, navigation) =>
        page.rowKey(event, navigation.focusedIndex)
      }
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
