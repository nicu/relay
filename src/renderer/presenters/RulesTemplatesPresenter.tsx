import { Divider, PillButton, Text } from '../primitives';
import styles from './RulesTemplatesPresenter.module.css';

/** "Start from" and a pill per template. */
export function RulesTemplatesPresenter({
  templates,
  onPick,
}: {
  templates: { id: string; label: string }[];
  onPick: (id: string) => void;
}) {
  return (
    <>
      <div className={styles.row}>
        <span className={styles.lead}>
          <Text variant="detailMuted">Start from</Text>
        </span>
        {templates.map((template) => (
          <PillButton
            key={template.id}
            label={template.label}
            onClick={() => onPick(template.id)}
          />
        ))}
      </div>
      <Divider />
    </>
  );
}
