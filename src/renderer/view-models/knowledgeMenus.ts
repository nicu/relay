// The Product page's menus as entries: Ask's "Read as" chips (reading the
// question another way, never reading its text again), and a Glossary
// concept's corrections. What a pick does comes in as a callback.

import type {
  ConceptSummary,
  QuestionKind,
  QuestionReading,
} from '../../shared/knowledge/api';
import type { CorrectionBody } from '../../shared/knowledge/types';
import type { MenuEntry } from '../hooks/useContextMenu';
import { KIND_WORDS, type ReadingChip } from './knowledge';

const KINDS = Object.keys(KIND_WORDS) as QuestionKind[];

/** Concepts to pick from, by name, leaving out `except`. */
function conceptEntries(
  concepts: readonly ConceptSummary[],
  except: ReadonlySet<string>,
  pick: (concept: ConceptSummary) => void,
): MenuEntry[] {
  return concepts
    .filter(
      (concept) => !except.has(concept.id) && concept.state !== 'rejected',
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((concept) => ({
      label: concept.name,
      meta: concept.aliases.join(', ') || undefined,
      run: () => pick(concept),
    }));
}

/** A value typed into the menu's field (`2.3.0`, `2026-06-01`). */
function typedEntry(
  label: string,
  field: string,
  set: (value: string) => void,
): MenuEntry {
  return {
    label,
    field,
    submenu: () => [],
    find: async (typed) => {
      const value = typed.trim();
      return value
        ? [
            {
              label: `${label.replace(/…$/, '')} ${value}`,
              run: () => set(value),
            },
          ]
        : [];
    },
    run: () => undefined,
  };
}

/** One chip's menu: what else it could read as. */
export function readingChipEntries(
  chip: ReadingChip,
  reading: QuestionReading,
  concepts: readonly ConceptSummary[],
  onReading: (next: QuestionReading) => void,
): MenuEntry[] {
  const chosen = new Set(reading.concepts.map((concept) => concept.id));
  const addConcept: MenuEntry = {
    label: 'Add concept',
    submenu: () =>
      conceptEntries(concepts, chosen, (concept) =>
        onReading({
          ...reading,
          concepts: [
            ...reading.concepts,
            { id: concept.id, name: concept.name },
          ],
        }),
      ),
    run: () => undefined,
  };
  if (chip.id === 'kind') {
    return [
      { header: 'Asks' },
      ...KINDS.map((kind) => ({
        label: KIND_WORDS[kind],
        checked: reading.kind === kind,
        run: () => onReading({ ...reading, kind }),
      })),
      { separator: true },
      addConcept,
    ];
  }
  if (chip.id.startsWith('concept:')) {
    const id = chip.id.slice('concept:'.length);
    const others = reading.concepts.filter((concept) => concept.id !== id);
    return [
      {
        label: 'Instead',
        submenu: () =>
          conceptEntries(concepts, chosen, (concept) =>
            onReading({
              ...reading,
              concepts: reading.concepts.map((one) =>
                one.id === id ? { id: concept.id, name: concept.name } : one,
              ),
            }),
          ),
        run: () => undefined,
      },
      addConcept,
      { separator: true },
      {
        label: 'Leave out',
        run: () => onReading({ ...reading, concepts: others }),
      },
    ];
  }
  if (chip.id === 'words') {
    return [
      {
        label: 'Leave out the words',
        run: () => onReading({ ...reading, words: [] }),
      },
    ];
  }
  if (chip.id === 'since') {
    return [
      typedEntry('Since…', 'A release or YYYY-MM-DD', (since) =>
        onReading({ ...reading, since }),
      ),
      {
        label: 'Leave out',
        run: () => {
          const { since: _since, ...rest } = reading;
          onReading(rest);
        },
      },
    ];
  }
  return [
    {
      label: 'today',
      checked: !reading.asOf,
      run: () => {
        const { asOf: _asOf, ...rest } = reading;
        onReading(rest);
      },
    },
    typedEntry('As of…', 'A release or YYYY-MM-DD', (asOf) =>
      onReading({ ...reading, asOf }),
    ),
    ...(reading.since
      ? []
      : [
          typedEntry('Since…', 'A release or YYYY-MM-DD', (since) =>
            onReading({ ...reading, since }),
          ),
        ]),
  ];
}

/** ⌥↵: every chip's menu, each a submenu (`Asks ▸`, `Concept 3DS ▸`). */
export function readingMenu(
  chips: readonly ReadingChip[],
  reading: QuestionReading,
  concepts: readonly ConceptSummary[],
  onReading: (next: QuestionReading) => void,
): MenuEntry[] {
  return [
    { header: 'Read as' },
    ...chips.map((chip): MenuEntry => ({
      label: `${chip.label} ${chip.value}`,
      submenu: () => readingChipEntries(chip, reading, concepts, onReading),
      run: () => undefined,
    })),
  ];
}

/** The concepts to add to a recorded answer. */
export function addConceptEntries(
  concepts: readonly ConceptSummary[],
  chosen: ReadonlySet<string>,
  add: (concept: ConceptSummary) => void,
): MenuEntry[] {
  return conceptEntries(concepts, chosen, add);
}

/**
 * A Glossary concept's menu: open it, accept or reject it, rename it, its
 * aliases, a parent, merge it into another. Each is one correction.
 */
export function glossaryMenu(
  concept: ConceptSummary,
  concepts: readonly ConceptSummary[],
  {
    correct,
    open,
    acceptKey,
    rejectKey,
  }: {
    correct: (body: CorrectionBody) => void;
    open: (id: string) => void;
    acceptKey?: string;
    rejectKey?: string;
  },
): MenuEntry[] {
  const self = new Set([concept.id]);
  const names = new Map(concepts.map((one) => [one.id, one.name]));
  return [
    { header: concept.name },
    { label: 'Open Concept', run: () => open(concept.id) },
    { separator: true },
    {
      label: 'Accept',
      accelerator: acceptKey,
      enabled: concept.state !== 'accepted',
      run: () => correct({ kind: 'concept.accept', concept: concept.id }),
    },
    {
      label: 'Reject',
      accelerator: rejectKey,
      enabled: concept.state !== 'rejected',
      run: () => correct({ kind: 'concept.reject', concept: concept.id }),
    },
    { separator: true },
    typedEntry('Rename to…', 'New name', (name) =>
      correct({ kind: 'concept.rename', concept: concept.id, name }),
    ),
    typedEntry('Add alias…', 'Another name for it', (alias) =>
      correct({ kind: 'concept.alias', concept: concept.id, alias }),
    ),
    ...(concept.aliases.length > 0
      ? [
          {
            label: 'Remove alias',
            submenu: () =>
              concept.aliases.map((alias): MenuEntry => ({
                label: alias,
                run: () =>
                  correct({
                    kind: 'concept.alias',
                    concept: concept.id,
                    alias,
                    remove: true,
                  }),
              })),
            run: () => undefined,
          },
        ]
      : []),
    {
      label: 'Add parent',
      submenu: () =>
        conceptEntries(
          concepts,
          new Set([concept.id, ...concept.parents]),
          (parent) =>
            correct({
              kind: 'concept.parent',
              concept: concept.id,
              parent: parent.id,
            }),
        ),
      run: () => undefined,
    },
    ...(concept.parents.length > 0
      ? [
          {
            label: 'Remove parent',
            submenu: () =>
              concept.parents.map((parent): MenuEntry => ({
                label: names.get(parent) ?? parent,
                run: () =>
                  correct({
                    kind: 'concept.parent',
                    concept: concept.id,
                    parent,
                    remove: true,
                  }),
              })),
            run: () => undefined,
          },
        ]
      : []),
    {
      label: 'Merge into',
      submenu: () =>
        conceptEntries(concepts, self, (into) =>
          correct({ kind: 'concept.merge', from: concept.id, into: into.id }),
        ),
      run: () => undefined,
    },
  ];
}
