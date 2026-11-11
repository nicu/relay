import type { ComponentType } from 'react';
import {
  fixedEndpoint,
  providerBaseUrl,
  type AssistantSettings,
} from '../../shared/assistant';
import {
  builtinModel,
  builtinModelOptions,
  DEFAULT_EMBEDDING_MODEL,
  modelDownloadActions,
  modelDownloadLine,
  type CatalogModelId,
} from '../../shared/builtin-models';
import { meaningLine } from '../../shared/knowledge/hybrid';
import type { AssistantPart } from '../../shared/settings';
import {
  apiKeyNote,
  modelChoice,
  privacyNote,
  PROVIDERS,
  withProvider,
} from '../../shared/settings-rows';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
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
  if (assistant.provider === 'builtin') {
    return (
      <SettingsRowPresenter
        {...props}
        description="Relay runs the model itself, in the Assistant's own process."
      >
        <SettingsActionsPresenter value="On this computer" />
      </SettingsRowPresenter>
    );
  }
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
  if (assistant.provider === 'builtin') {
    return (
      <SettingsRowPresenter
        {...props}
        description="Small open models Relay runs itself. Gemma 4 E2B is quick and reliable; Gemma 4 E4B and Qwen 3 4B are more careful and slower; gpt-oss 20B is the biggest (untested here) and needs a lot of memory; Gemma 3 answers only from the issue. Gemma 3 under the Gemma terms of use, the others Apache 2.0."
      >
        <SettingsSelectContainer
          label={row.label}
          options={builtinModelOptions()}
          value={assistant.model}
          shown={builtinModel(assistant.model)?.label ?? 'Choose a model'}
          onSelect={pick}
        />
      </SettingsRowPresenter>
    );
  }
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
  if (prefs.assistant.provider === 'builtin') {
    return (
      <SettingsRowPresenter {...props} description="None needed.">
        <SettingsActionsPresenter value="—" />
      </SettingsRowPresenter>
    );
  }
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

/**
 * A catalog model's download (a Built-in model, or search's embedding
 * model): its line, and Download, Pause, Resume or Remove. `ready`: what
 * the row says under it once the model is here, in place of the line's.
 */
function DownloadRow(props: Row & { id: CatalogModelId; ready?: string }) {
  const { id, ready } = props;
  const download = useStore('assistant.models')[id];
  const shown = modelDownloadLine(download);
  const line =
    ready && download.state === 'ready' ? { ...shown, detail: ready } : shown;
  const run = {
    download: () => void runCommand('assistant.downloadModel', { id }),
    pause: () => void runCommand('assistant.pauseModelDownload', { id }),
    remove: () => void runCommand('assistant.removeModel', { id }),
  };
  return (
    <SettingsRowPresenter {...props} description={line.detail}>
      <SettingsStatusPresenter tone={line.tone} text={line.text} />
      <SettingsActionsPresenter
        actions={modelDownloadActions(download).map((action) => ({
          label: action.label,
          danger: action.command === 'remove',
          onClick: run[action.command],
        }))}
      />
    </SettingsRowPresenter>
  );
}

function StatusRow(props: Row) {
  const { modelTest, onTestModel, prefs } = props;
  const builtin = builtinModel(prefs.assistant.model);
  if (prefs.assistant.provider === 'builtin' && builtin) {
    return <DownloadRow {...props} id={builtin.id} />;
  }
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

/** Search's embedding model: downloaded like a Built-in model, whatever the provider. */
function SearchModelRow(props: Row) {
  const meaning = useStore('knowledge.status').meaning;
  return (
    <DownloadRow
      {...props}
      id={DEFAULT_EMBEDDING_MODEL}
      ready={meaningLine(meaning)}
    />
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
  searchModel: SearchModelRow,
};

/** Settings › Model and Assistant: one row per part of the assistant's setup. */
export function SettingsAssistantRowContainer(props: Row) {
  const Part = PARTS[props.control.part];
  return <Part {...props} />;
}
