import { useSkills } from '../data/useSkills';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useSkillsCursor } from '../hooks/useSkillsCursor';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { SkillEditorPanelContainer } from './SkillEditorPanelContainer';

/**
 * The Skills page's right panel: the open skill's editor (name, icon,
 * scope, instructions, reads, result).
 */
export function SkillEditorContainer() {
  const cursor = useSkillsCursor();
  const skills = useSkills();
  const skill = skills.data?.find((r) => r.id === cursor.current);
  const phase = useLoaderVisible(skills.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  if (!skill) {
    return (
      <MessagePresenter
        title="No skill open"
        detail="Pick a skill in the list, or start a new one."
      />
    );
  }
  return (
    <SidePanelSwitchContainer
      firstLabel="Skill"
      reset={skill.id}
      details={(sideSwitch) => (
        <SkillEditorPanelContainer
          key={skill.id}
          skill={skill}
          focusEditor={cursor.focusEditor}
          sideSwitch={sideSwitch}
        />
      )}
    />
  );
}
