import type { ComponentType } from 'react';
import {
  fixedEndpoint,
  providerBaseUrl,
  type AssistantSettings,
} from '../../shared/assistant';
import type { AssistantPart } from '../../shared/settings';
import {
  apiKeyNote,
  modelChoice,
  privacyNote,
  PROVIDERS,
  withProvider,
} from '../../shared/settings-rows';
import { runCommand } from '../hooks/useCommands';
import { patchAssistant, setPref } from '../hooks/settingsCommands';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsRowPresenter } from '../presenters/SettingsRowPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { Segmented, SettingsBlock } from '../primitives';
import { modelTestLine, type SettingsRowOf } from '../view-models/settingsPage';
import { SettingsAnswerTimesContainer } from './SettingsAnswerTimesContainer';
import { SettingsQuickActionsContainer } from './SettingsQuickActionsContainer';
import { SettingsSecretContainer } from './SettingsSecretContainer';
import { SettingsSelectContainer } from './SettingsSelectContainer';
import { SettingsTextContainer } from './SettingsTextContainer';

type Row = SettingsRowOf<'assistant'>;

function ProviderRow(props: Row) {
  const { row, prefs, onTestModel } = props;
  const assistant = prefs.assistant;
  return (
    <SettingsRowPresenter {...props}>
      <Segmented
        label={row.label}
        options={PROVIDERS}
        value={assistant.provider}
        onChange={(value) =>
          void setPref(
            'assistant',
            withProvider(assistant, value as AssistantSettings['provider']),
          ).then(onTestModel)
        }
      />
    </SettingsRowPresenter>
  );
}

function BaseUrlRow(props: Row) {
  const { row, prefs } = props;
  const assistant = prefs.assistant;
  if (fixedEndpoint(assistant.provider)) {
    return (
      <SettingsRowPresenter {...props} description="Set by the provider.">
        <SettingsActionsPresenter value={providerBaseUrl(assistant)} />
      </SettingsRowPresenter>
    );
  }
  return (
    <SettingsRowPresenter {...props}>
      <SettingsTextContainer
        label={row.label}
        value={assistant.baseUrl}
        placeholder="http://host:port/v1"
        confirm="Use"
        onSave={(baseUrl) => void patchAssistant(assistant, { baseUrl })}
      />
    </SettingsRowPresenter>
  );
}

function ModelRow(props: Row) {
  const { row, prefs, modelTest } = props;
  const assistant = prefs.assistant;
  const pick = (model: string) => void patchAssistant(assistant, { model });
  const choice = modelChoice(assistant, modelTest.result?.models ?? []);
  return (
    <SettingsRowPresenter {...props} description={choice.note}>
      {choice.kind === 'typed' ? (
        <SettingsTextContainer
          label={row.label}
          value={assistant.model}
          placeholder="Model name"
          onSave={pick}
        />
      ) : (
        <SettingsSelectContainer
          label={row.label}
          options={choice.models.map((model) => ({
            value: model,
            label: model,
          }))}
          value={assistant.model}
          shown={choice.shown}
          onSelect={pick}
        />
      )}
    </SettingsRowPresenter>
  );
}

function ApiKeyRow(props: Row) {
  const { row, prefs, modelTest, onTestModel } = props;
  return (
    <SettingsRowPresenter
      {...props}
      description={apiKeyNote(prefs.assistant.provider)}
    >
      <SettingsSecretContainer
        label={row.label}
        stored={modelTest.result?.hasKey}
        save={(key) =>
          void runCommand('assistant.setApiKey', { key }).then(onTestModel)
        }
      />
    </SettingsRowPresenter>
  );
}

function StatusRow(props: Row) {
  const { modelTest, onTestModel } = props;
  const line = modelTestLine(modelTest);
  return (
    <SettingsRowPresenter {...props} description={line.detail}>
      <SettingsStatusPresenter tone={line.tone} text={line.text} />
      <SettingsActionsPresenter
        actions={[{ label: 'Test', onClick: onTestModel }]}
      />
    </SettingsRowPresenter>
  );
}

function TimingsRow({ row, prefs, flash }: Row) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsAnswerTimesContainer model={prefs.assistant.model} />
    </SettingsBlock>
  );
}

function QuickActionsRow({ row, prefs, onClose }: Row) {
  return (
    <SettingsQuickActionsContainer
      rowId={row.id}
      prefs={prefs}
      onClose={onClose}
    />
  );
}

function PrivacyRow(props: Row) {
  return (
    <SettingsRowPresenter
      {...props}
      description={privacyNote(props.prefs.assistant)}
    />
  );
}

const PARTS: Record<AssistantPart, ComponentType<Row>> = {
  provider: ProviderRow,
  baseUrl: BaseUrlRow,
  model: ModelRow,
  apiKey: ApiKeyRow,
  status: StatusRow,
  timings: TimingsRow,
  quickActions: QuickActionsRow,
  privacy: PrivacyRow,
};

/** Settings › Model and Assistant: one row per part of the assistant's setup. */
export function SettingsAssistantRowContainer(props: Row) {
  const Part = PARTS[props.control.part];
  return <Part {...props} />;
}
