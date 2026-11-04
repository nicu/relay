import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { ConceptSummary } from '../../shared/knowledge/api';
import { useKnowledgeAnswer } from '../data/useKnowledge';
import {
  openKnowledgeSource,
  rememberSource,
  setAskReading,
  type AskState,
} from '../hooks/productPage';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePlatform } from '../hooks/usePlatform';
import { ReadingChipsPresenter } from '../presenters/AskBoxPresenter';
import { AnswerCardPresenter } from '../presenters/AnswerCardPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import {
  answerCardView,
  answerMarkdown,
  canRecordAnswer,
  citationsOf,
  readingChips,
} from '../view-models/knowledge';
import { readingChipEntries, readingMenu } from '../view-models/knowledgeMenus';
import { RecordAnswerContainer } from './RecordAnswerContainer';

/**
 * Ask's answer to the question asked: how it was read (chips that read it
 * another way, re-running it), the answer card, and its commands: ⌥↵ edits
 * the reading, ⌥1–⌥9 open citations (through `openCite`), Copy as
 * Markdown, Record an answer… where nothing answers.
 */
export function ProductAnswerContainer({
  asked,
  concepts,
  openCite,
}: {
  asked: AskState;
  concepts: readonly ConceptSummary[];
  openCite: RefObject<((n: number) => void) | null>;
}) {
  const answer = useKnowledgeAnswer(asked.question, asked.reading);
  const phase = useLoaderVisible(answer.status === 'loading', 'answer');
  const { shortcutFor } = usePlatform();
  const openMenu = useContextMenu();
  const [recording, setRecording] = useState(false);
  const data = answer.data;
  const citations = useMemo(
    () => (data ? citationsOf(data) : new Map()),
    [data],
  );

  const open = (n: number) => {
    const cited = citations.get(n);
    if (!cited) return;
    rememberSource(cited.id, cited.source);
    void runCommand('knowledge.openEvidence', { id: cited.id });
  };
  useEffect(() => {
    openCite.current = open;
    return () => {
      openCite.current = null;
    };
  });

  const chips = data ? readingChips(data.reading) : [];
  const recordable = !!data && canRecordAnswer(data);
  useCommandHandler(
    'knowledge.editReading',
    () => {
      if (!data) return;
      const at = document.activeElement ?? undefined;
      void openMenu(
        readingMenu(chips, data.reading, concepts, setAskReading),
        at,
      );
    },
    !!data,
  );
  useCommandHandler(
    'knowledge.copyAnswer',
    () => {
      if (data) void runCommand('app.copyText', { text: answerMarkdown(data) });
    },
    !!data,
  );
  useCommandHandler(
    'knowledge.recordAnswer',
    () => setRecording(true),
    recordable,
  );

  if (!data) {
    if (answer.status === 'error') {
      return (
        <MessagePresenter
          testId="answer-error"
          title="Couldn’t answer"
          detail={answer.error}
          tone="error"
        />
      );
    }
    return phase === 'loader' ? (
      <Loader size="panel" label="Reading the evidence" />
    ) : null;
  }

  const view = answerCardView(data);
  const ambiguous = data.reading.ambiguous;
  return (
    <>
      <ReadingChipsPresenter
        chips={chips}
        editShortcut={shortcutFor('knowledge.editReading')}
        chooser={
          ambiguous && {
            term: ambiguous.term,
            choices: ambiguous.choices,
            onChoose: (id) => {
              const choice = ambiguous.choices.find((one) => one.id === id);
              if (!choice) return;
              const { ambiguous: _asked, ...reading } = data.reading;
              setAskReading({
                ...reading,
                concepts: [...reading.concepts, choice],
              });
            },
          }
        }
        onChip={(chip) =>
          void openMenu(
            readingChipEntries(chip, data.reading, concepts, setAskReading),
          )
        }
      />
      <AnswerCardPresenter
        {...view}
        copy={{
          shortcut: shortcutFor('knowledge.copyAnswer'),
          onCopy: () => void runCommand('knowledge.copyAnswer', undefined),
        }}
        record={
          recordable
            ? {
                shortcut: shortcutFor('knowledge.recordAnswer'),
                onRecord: () => setRecording(true),
              }
            : undefined
        }
        onOpenCite={open}
        onOpenSource={(n) => {
          const cited = citations.get(n);
          if (cited) openKnowledgeSource(cited.source);
        }}
      />
      {recording && (
        <RecordAnswerContainer
          answer={data}
          concepts={concepts}
          onClose={() => setRecording(false)}
        />
      )}
    </>
  );
}
