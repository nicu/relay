import { SettingsThemeCard, type ThemePreview } from '../primitives';
import styles from './SettingsThemesPresenter.module.css';

/** The three theme cards; picking one applies it at once. */
export function SettingsThemesPresenter({
  themes,
  onSelect,
}: {
  themes: { id: ThemePreview; name: string; selected: boolean }[];
  onSelect: (id: ThemePreview) => void;
}) {
  return (
    <div className={styles.grid} role="radiogroup" aria-label="Theme">
      {themes.map((theme) => (
        <SettingsThemeCard
          key={theme.id}
          preview={theme.id}
          name={theme.name}
          selected={theme.selected}
          onSelect={() => onSelect(theme.id)}
        />
      ))}
    </div>
  );
}
