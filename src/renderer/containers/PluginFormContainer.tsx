import { splitPluginCommandId } from '../../shared/plugins/manifest';
import type { PluginFormField } from '../../shared/plugins/forms';
import { useIssueCandidates } from '../hooks/useIssueCandidates';
import { usePeopleMenu } from '../hooks/usePeopleMenu';
import { usePluginForm, type PluginFormRequest } from '../hooks/usePluginForm';
import { useStore } from '../hooks/useStore';
import type { FormFieldView } from '../presenters/FormFieldsPresenter';
import { PluginFormPresenter } from '../presenters/PluginFormPresenter';
import { MenuPickContainer } from './MenuPickContainer';
import { SettingsSelectContainer } from './SettingsSelectContainer';

/**
 * A plugin's form (`plugins.ask`): Relay's dialog for the fields its command
 * asked for, the move dialog's fields and the app's pickers (an issue from
 * the `#` menu's, someone from the people menu), submitted back to it.
 */
export function PluginFormContainer({
  request,
  onClose,
}: {
  request: PluginFormRequest;
  onClose: () => void;
}) {
  const form = usePluginForm(request, onClose);
  const plugins = useStore('plugins.list');
  const candidates = useIssueCandidates();
  const peopleMenu = usePeopleMenu();
  const pluginId = splitPluginCommandId(request.command)?.plugin;
  const plugin =
    plugins.find((info) => info.manifest.id === pluginId)?.manifest.name ?? '';

  const viewOf = (field: PluginFormField): FormFieldView => {
    const value = form.values[field.key];
    const text = typeof value === 'string' ? value : '';
    const base = {
      id: field.key,
      name: field.required ? `${field.label} *` : field.label,
      ...(field.hint ? { hint: field.hint } : {}),
      ...(form.errors[field.key] ? { error: form.errors[field.key] } : {}),
    };
    switch (field.type) {
      case 'toggle':
        return { ...base, checked: value === true };
      case 'choice':
        return {
          ...base,
          pick: (
            <SettingsSelectContainer<string>
              label={field.label}
              options={field.options}
              value={text}
              shown={
                field.options.find((option) => option.value === text)?.label ??
                `Pick ${field.label}`
              }
              onSelect={(picked) => form.set(field.key, picked)}
            />
          ),
        };
      case 'issue':
        return {
          ...base,
          pick: (
            <MenuPickContainer
              label={field.label}
              shown={
                text
                  ? [text, form.shown[field.key]].filter(Boolean).join(' ')
                  : 'Pick an issue'
              }
              load={async () => ({
                entries: candidates.issues.map((issue) =>
                  candidates.row(
                    issue,
                    (picked) => form.set(field.key, picked.key, picked.summary),
                    issue.key === text,
                  ),
                ),
                options: {
                  label: field.label,
                  ...candidates.options((picked) =>
                    form.set(field.key, picked.key, picked.summary),
                  ),
                },
              })}
            />
          ),
        };
      case 'person':
        return {
          ...base,
          pick: (
            <MenuPickContainer
              label={field.label}
              shown={form.shown[field.key] ?? (text || 'Pick someone')}
              load={() =>
                peopleMenu({
                  label: field.label,
                  current: text || undefined,
                  pick: (person) =>
                    person && form.set(field.key, person.id, person.name),
                })
              }
            />
          ),
        };
      case 'multiline':
        return {
          ...base,
          input: 'paragraph',
          value: text,
          placeholder: field.placeholder,
        };
      case 'date':
        return { ...base, input: 'date', value: text };
      case 'text':
        return {
          ...base,
          input: 'text',
          value: text,
          placeholder: field.placeholder,
        };
    }
  };

  return (
    <PluginFormPresenter
      title={form.asks.title}
      plugin={plugin}
      submit={form.asks.submit}
      fields={form.asks.fields.map(viewOf)}
      error={form.error}
      busy={form.busy}
      onField={(key, value) => form.set(key, value)}
      onToggle={(key, on) => form.set(key, on)}
      onSubmit={form.submit}
      onCancel={onClose}
    />
  );
}
