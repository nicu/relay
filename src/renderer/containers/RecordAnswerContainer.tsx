import { useState } from 'react';
import type { Answer, ConceptSummary } from '../../shared/knowledge/api';
import { useMutation } from '../data/useMutation';
import { useMenuButton } from '../hooks/useContextMenu';
import {
  RecordAnswerPresenter,
  type RecordedStatus,
} from '../presenters/RecordAnswerPresenter';
import { addConceptEntries } from '../view-models/knowledgeMenus';

/**
 * Record an answer… (docs/plans/product-knowledge.md §4.6): the answer, who
 * or what it rests on, its concepts (the question's to start with) and its
 * status, recorded as one correction. Undo takes it back.
 */
export function RecordAnswerContainer({
  answer,
  concepts,
  onClose,
}: {
  answer: Answer;
  concepts: readonly ConceptSummary[];
  onClose: () => void;
}) {
  const correct = useMutation('knowledgeCorrect');
  const addMenu = useMenuButton();
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState<RecordedStatus>('shipped');
  const [chosen, setChosen] = useState(answer.reading.concepts);
  const canRecord = !!text.trim() && !!source.trim() && !correct.pending;

  const record = async () => {
    if (!canRecord) return;
    const failed = await correct.run({
      body: {
        kind: 'answer',
        question: answer.question,
        text: text.trim(),
        source: source.trim(),
        concepts: chosen.map((concept) => concept.id),
        status,
      },
    });
    if (!failed) onClose();
  };

  return (
    <RecordAnswerPresenter
      question={answer.question}
      text={text}
      source={source}
      concepts={chosen}
      status={status}
      addButtonRef={addMenu.buttonRef}
      canRecord={canRecord}
      onText={setText}
      onSource={setSource}
      onStatus={setStatus}
      onRemoveConcept={(id) =>
        setChosen((was) => was.filter((concept) => concept.id !== id))
      }
      onAddConcept={() =>
        void addMenu.show(
          addConceptEntries(
            concepts,
            new Set(chosen.map((concept) => concept.id)),
            (concept) =>
              setChosen((was) => [
                ...was,
                { id: concept.id, name: concept.name },
              ]),
          ),
          { search: 'Concept' },
        )
      }
      onRecord={() => void record()}
      onCancel={onClose}
    />
  );
}
