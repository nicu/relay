import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useKnowledgeConcepts } from '../data/useKnowledge';
import { citationKey, requestAsk, useAskState } from '../hooks/productPage';
import { AskLayout } from '../layouts/ProductPageLayout';
import { AskBoxPresenter } from '../presenters/AskBoxPresenter';
import { TrySuggestionsPresenter } from '../presenters/TrySuggestionsPresenter';
import { trySuggestions } from '../view-models/knowledge';
import { ProductAnswerContainer } from './ProductAnswerContainer';

/**
 * Ask (docs/plans/product-knowledge.md §5, mock 05): the question box (↵
 * asks), then the answer with how it was read; questions to try under it.
 * ⌥1–⌥9 open the answer's citations in the side panel.
 */
export function ProductAskContainer() {
  const asked = useAskState();
  const [draft, setDraft] = useState(asked?.question ?? '');
  const concepts = useKnowledgeConcepts();
  const inputRef = useRef<HTMLInputElement>(null);
  const openCite = useRef<((n: number) => void) | null>(null);

  // A question asked from elsewhere (⌘K, a Try chip) fills the box.
  const askedN = asked?.n;
  useEffect(() => {
    if (asked) setDraft(asked.question);
    // Only a new question, not a new reading of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedN]);
  useEffect(() => {
    if (!asked) inputRef.current?.focus();
    // Once, on showing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    const n = citationKey(event);
    if (n === null || !openCite.current) return;
    event.preventDefault();
    openCite.current(n);
  };

  return (
    <AskLayout
      onKeyDown={onKeyDown}
      box={
        <AskBoxPresenter
          inputRef={inputRef}
          question={draft}
          onQuestionChange={setDraft}
          onKeyDown={(event) => {
            const plain =
              !event.altKey &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey;
            if (event.key !== 'Enter' || !plain || !draft.trim()) return;
            event.preventDefault();
            requestAsk(draft.trim());
          }}
        />
      }
      answer={
        asked && (
          <ProductAnswerContainer
            key={asked.n}
            asked={asked}
            concepts={concepts.data ?? []}
            openCite={openCite}
          />
        )
      }
      footer={
        <TrySuggestionsPresenter
          suggestions={trySuggestions(concepts.data ?? [])}
          onTry={(question) => {
            setDraft(question);
            requestAsk(question);
          }}
        />
      }
    />
  );
}
