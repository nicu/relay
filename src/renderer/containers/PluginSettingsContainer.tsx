import { useState } from 'react';
import { errorMessage } from '../../shared/errors';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { PluginSettingsPresenter } from '../presenters/PluginSettingsPresenter';
import { PluginPreviewsContainer } from './PluginPreviewsContainer';
import type { PluginSettingsRequest } from '../view-models/dialogRequests';
import {
  pluginSettingsForm,
  pluginSettingsView,
} from '../view-models/pluginSettings';
import { SettingsSelectContainer } from './SettingsSelectContainer';

/**
 * A plugin's settings dialog (docs/plugins.md › Settings), drawn from its
 * manifest: Save keeps them (`plugins.saveSettings`), then runs what asked
 * for them first, if anything did; a refusal stays in the dialog.
 */
export function PluginSettingsContainer({
  request,
  onClose,
}: {
  request: PluginSettingsRequest;
  onClose: () => void;
}) {
  const plugins = useStore('plugins.list') ?? [];
  const stored = useStore('plugins.settings') ?? {};
  const manifest = plugins.find(
    (plugin) => plugin.manifest.id === request.plugin,
  )?.manifest;
  const [form, setForm] = useState(() =>
    manifest ? pluginSettingsForm(manifest, stored[request.plugin]) : {},
  );
  const [namesShown, setNamesShown] = useState<string | null>(null);
  const [tab, setTab] = useState<string | null>(null);
  // A choice field's previews: drawing (its key), then shown.
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [previews, setPreviews] = useState<{
    key: string;
    previews: { choice: string; image: string }[];
  } | null>(null);
  const [error, setError] = useState<string | undefined>();
  if (!manifest) return null;

  const view = pluginSettingsView(manifest, form, tab);
  const set = (key: string, value: string) =>
    setForm((was) => ({ ...was, [key]: value }));
  const picks = Object.fromEntries(
    manifest.settings
      .filter((field) => field.kind === 'choice')
      .map((field) => [
        field.key,
        <SettingsSelectContainer<string>
          key={field.key}
          label={field.label}
          options={(field.choices ?? []).map((choice) => ({
            value: choice,
            label: choice,
          }))}
          value={form[field.key] ?? ''}
          onSelect={(value) => set(field.key, value)}
        />,
      ]),
  );

  const save = () => {
    void runCommand('plugins.saveSettings', {
      plugin: manifest.id,
      values: form,
    }).then(
      () => {
        onClose();
        const then = request.then?.call;
        if (then) void runCommand(then.id, then.params);
      },
      (failed: unknown) => setError(errorMessage(failed)),
    );
  };

  const previewed = previews
    ? manifest.settings.find((field) => field.key === previews.key)
    : undefined;
  return (
    <>
      <PluginSettingsPresenter
        title={`${manifest.name} settings`}
        asked={
          request.then
            ? `Set up ${manifest.name} first: once saved, it goes on.`
            : undefined
        }
        view={view}
        picks={picks}
        namesShown={namesShown}
        error={error}
        onField={set}
        onTab={setTab}
        previewing={previewing}
        onPreview={(key) => {
          setPreviewing(key);
          void runCommand('plugins.previews', { plugin: manifest.id, key })
            .then(
              (drawn) => setPreviews({ key, previews: drawn?.previews ?? [] }),
              (failed: unknown) => setError(errorMessage(failed)),
            )
            .finally(() => setPreviewing(null));
        }}
        onOpenFolder={() =>
          void runCommand('plugins.openFolder', { plugin: manifest.id }).catch(
            (failed: unknown) => setError(errorMessage(failed)),
          )
        }
        onToggleNames={(key) =>
          setNamesShown((shown) => (shown === key ? null : key))
        }
        onSave={save}
        onCancel={onClose}
      />
      {previews && previewed && (
        <PluginPreviewsContainer
          label={previewed.label}
          previews={previews.previews}
          start={form[previews.key] ?? ''}
          onUse={(choice) => {
            set(previews.key, choice);
            setPreviews(null);
          }}
          onClose={() => setPreviews(null)}
        />
      )}
    </>
  );
}
