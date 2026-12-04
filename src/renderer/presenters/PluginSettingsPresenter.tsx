import type { KeyboardEvent, ReactNode } from 'react';
import {
  Button,
  Dialog,
  FormField,
  Notice,
  PanelTabs,
  testAttrs,
  Text,
  TextField,
} from '../primitives';
import type { PluginSettingsView } from '../view-models/pluginSettings';
import styles from './PluginSettingsPresenter.module.css';

/**
 * A plugin's settings (docs/plugins.md › Settings): its manifest's fields
 * under their headings, and a line saying so when they're the open
 * workspace's own. A file shows the name it goes by in the plugin's folder
 * with Open folder, and a template's names it fills; a choice with
 * pictures (templates), Preview beside it. When a command asked for them first, a line
 * says so and Save runs it. ⌘↵ saves; Esc closes, keeping nothing.
 */
export function PluginSettingsPresenter({
  title,
  asked,
  view,
  picks,
  namesShown,
  error,
  onField,
  onOpenFolder,
  previewing,
  onPreview,
  onTab,
  onToggleNames,
  onSave,
  onCancel,
}: {
  /** "Invoice settings". */
  title: string;
  /** A command waits for these: "Set up Invoice to make one." */
  asked?: string;
  view: PluginSettingsView;
  /** A `choice` field's picker, by key. */
  picks: Record<string, ReactNode>;
  /** The file field whose names show. */
  namesShown: string | null;
  error?: string;
  onField: (key: string, value: string) => void;
  /** Opens the plugin's folder, where a `file` goes. */
  onOpenFolder: () => void;
  /** The choice field whose previews are being drawn (its button waits). */
  previewing?: string | null;
  /** Shows a choice field's choices as pictures. */
  onPreview: (key: string) => void;
  /** Shows another of its tabs. */
  onTab: (tab: string) => void;
  onToggleNames: (key: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const canSave = view.missing.length === 0;
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (!(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    if (canSave) onSave();
  };
  let first = true;
  return (
    <Dialog
      testId="plugin-settings"
      title={title}
      closable
      onDismiss={onCancel}
      footer={
        <>
          <Button
            testId="plugin-settings-cancel"
            variant="flat"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            testId="plugin-settings-save"
            variant="primary"
            disabled={!canSave}
            onClick={onSave}
          >
            Save
          </Button>
        </>
      }
    >
      <div className={styles.form} onKeyDown={onKeyDown}>
        {asked && (
          <Notice testId="plugin-settings-asked" tone="accent">
            {asked}
          </Notice>
        )}
        {view.tab !== null && (
          <PanelTabs
            testId="plugin-settings-tabs"
            label="Settings"
            variant="underline"
            tabs={view.tabs.map((tab) => ({ value: tab, label: tab }))}
            value={view.tab}
            onChange={onTab}
          />
        )}
        {view.perWorkspace && (
          <Text testId="plugin-settings-workspace" variant="detailMuted">
            Kept for this workspace: each Jira workspace has its own.
          </Text>
        )}
        {view.groups.map((group) => (
          <section
            key={group.heading ?? ''}
            className={styles.group}
            {...testAttrs('plugin-settings-group')}
          >
            {group.heading && <Text variant="heading">{group.heading}</Text>}
            {group.fields.map((field) => {
              const testId = {
                id: 'plugin-setting',
                'data-setting': field.key,
              };
              const autoFocus = first && field.kind !== 'file';
              if (autoFocus) first = false;
              const file = (
                <FormField testId={testId} label={field.label}>
                  <div className={styles.file}>
                    <Text testId="plugin-setting-file" variant="mono" truncate>
                      {field.fileName}
                    </Text>
                    <Button
                      testId="plugin-setting-open-folder"
                      size="md"
                      onClick={onOpenFolder}
                    >
                      Open folder
                    </Button>
                  </div>
                </FormField>
              );
              const typed = (
                <TextField
                  testId={testId}
                  label={field.label}
                  value={field.value}
                  placeholder={field.placeholder}
                  multiline={field.kind === 'multiline'}
                  rows={3}
                  autoFocus={autoFocus}
                  onChange={(value) => onField(field.key, value)}
                />
              );
              const controls: Partial<Record<typeof field.kind, ReactNode>> = {
                choice: (
                  <FormField testId={testId} label={field.label}>
                    {field.preview ? (
                      <div className={styles.file}>
                        {picks[field.key]}
                        <Button
                          testId="plugin-setting-preview"
                          size="md"
                          disabled={previewing === field.key}
                          onClick={() => onPreview(field.key)}
                        >
                          {previewing === field.key ? 'Drawing…' : 'Preview'}
                        </Button>
                      </div>
                    ) : (
                      picks[field.key]
                    )}
                  </FormField>
                ),
                file,
              };
              const control = controls[field.kind] ?? typed;
              return (
                <div key={field.key} className={styles.field}>
                  {control}
                  {field.description && (
                    <Text variant="detailMuted">{field.description}</Text>
                  )}
                  {field.names && (
                    <>
                      <div>
                        <Button
                          testId="plugin-setting-names-toggle"
                          size="xs"
                          variant="flat"
                          expanded={namesShown === field.key}
                          onClick={() => onToggleNames(field.key)}
                        >
                          {namesShown === field.key
                            ? 'Hide the names it fills'
                            : `Show the names it fills (${field.names.length})`}
                        </Button>
                      </div>
                      {namesShown === field.key && (
                        <dl
                          className={styles.names}
                          {...testAttrs('plugin-setting-names')}
                        >
                          {field.names.map((name) => (
                            <div key={name.name} className={styles.name}>
                              <dt>
                                <Text variant="mono">{name.name}</Text>
                              </dt>
                              <dd>
                                <Text variant="detailMuted">{name.about}</Text>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </section>
        ))}
        {!canSave && (
          <Text testId="plugin-settings-missing" variant="detailMuted">
            {`Still needed: ${view.missing.join(', ')}`}
          </Text>
        )}
        {error && (
          <Text testId="plugin-settings-error" variant="error">
            {error}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
