import { Button, Dialog, Text } from '../primitives';
import {
  FormFieldsPresenter,
  submitOnEnter,
  type FormFieldView,
} from './FormFieldsPresenter';
import styles from './PluginFormPresenter.module.css';

/**
 * A plugin's form (docs/plugins.md › Forms): the fields its command asked
 * for, drawn as the move dialog's, its errors under them, and its own
 * button. The plugin names the words; Relay draws everything.
 */
export function PluginFormPresenter({
  title,
  plugin,
  submit,
  fields,
  error,
  busy,
  onField,
  onToggle,
  onSubmit,
  onCancel,
}: {
  title: string;
  /** The plugin asking, under the title. */
  plugin: string;
  /** The primary button's word. */
  submit: string;
  fields: FormFieldView[];
  /** Why the whole form was refused. */
  error?: string;
  /** Sent, waiting for the plugin. */
  busy: boolean;
  onField: (id: string, value: string) => void;
  onToggle: (id: string, on: boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      testId="plugin-form"
      title={title}
      meta={plugin}
      onDismiss={onCancel}
      footer={
        <>
          <Button testId="plugin-form-cancel" variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            testId="plugin-form-submit"
            variant="primary"
            disabled={busy}
            onClick={onSubmit}
          >
            {submit}
          </Button>
        </>
      }
    >
      <div className={styles.form} onKeyDown={submitOnEnter(onSubmit)}>
        <FormFieldsPresenter
          testId="plugin-form-field"
          fields={fields}
          onField={onField}
          onToggle={onToggle}
        />
        {error && (
          <Text testId="plugin-form-error" variant="error">
            {error}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
