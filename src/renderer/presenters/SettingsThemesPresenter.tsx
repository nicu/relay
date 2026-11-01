import { SettingsThemeCard, type ThemePreview } from '../primitives';
import styles from './SettingsThemesPresenter.module.css';

/** The theme cards, three to a row; picking one applies it at once. */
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
          testId={{ id: 'settings-theme', 'data-theme-id': theme.id }}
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
