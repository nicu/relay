// Product knowledge (docs/plans/product-knowledge.md §5): ask a question and
// get an answer that cites its evidence, browse concepts, their history,
// one piece of evidence and the conflicts. Reads are the same views the
// window shows, compact; recording an answer is the one write, a
// correction through `knowledgeCorrect`.

import { z } from 'zod';
import { conceptKey } from '../../../shared/knowledge/concepts';
import type { McpToolDef } from '../types';
import { ok, read, tool, writeOrAsk, type McpToolDeps } from './shared';

/**
 * A view, compact: highlight offsets dropped (they're for drawing), and
 * empty lists and absent values left out. Citations stay whole.
 */
export function compact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compact);
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    if (key === 'highlight' || field === null || field === undefined) continue;
    if (Array.isArray(field) && field.length === 0) continue;
    out[key] = compact(field);
  }
  return out;
}

const conceptRef = z
  .string()
  .min(1)
  .describe(
    'A concept id as knowledge_concepts lists it (`concept:travel-protection`).',
  );

const readingShape = z
  .object({
    kind: z.enum([
      'does',
      'should',
      'which',
      'when',
      'who',
      'changes',
      'about',
      'why',
    ]),
    concepts: z.array(z.object({ id: z.string(), name: z.string() })),
    words: z.array(z.string()),
    asOf: z.string().optional(),
    since: z.string().optional(),
  })
  .describe(
    "How to read the question, as a previous answer's `reading` gives it, edited: replaces reading the text.",
  );

export function knowledgeTools(deps: McpToolDeps): McpToolDef[] {
  /** Concept ids from ids or names; throws a sentence naming the unknown ones. */
  const conceptIds = (refs: string[]) => {
    const concepts = read(deps, 'knowledgeConcepts', { all: true }).data;
    const unknown: string[] = [];
    const ids = refs.flatMap((ref) => {
      const found = concepts.find(
        (one) =>
          one.id === ref ||
          [one.name, ...one.aliases].some(
            (term) => conceptKey(term) === conceptKey(ref),
          ),
      );
      if (!found) unknown.push(ref);
      return found ? [found.id] : [];
    });
    if (unknown.length) {
      throw new Error(
        `No concept ${unknown.join(', ')}. knowledge_concepts lists them.`,
      );
    }
    return [...new Set(ids)];
  };

  return [
    tool({
      name: 'knowledge_ask',
      mode: 'read',
      description:
        'Answers a question about how the product behaves or should, from Jira and code evidence, without a model: `result` (answered, conflicting, evidence-only, no-evidence), a `lead` whose sentences cite numbered evidence, the evidence by group (code, spec, decisions, planned, discussed, recorded), a timeline, conflicts and what was searched. Quotes are verbatim; cite them by `n`. A `why` question comes back with `needsAgent` and the closest evidence. Edit `reading` to re-ask with other concepts or words.',
      input: {
        question: z
          .string()
          .min(1)
          .max(500)
          .describe('The question, as a person would ask it.'),
        reading: readingShape.optional(),
      },
      run: ({ question, reading }) =>
        ok(
          compact(
            read(deps, 'knowledgeAsk', {
              question,
              ...(reading && { reading }),
            }).data,
          ),
        ),
    }),
    tool({
      name: 'knowledge_concepts',
      mode: 'read',
      description:
        "Lists the product's concepts (the glossary): name, aliases, parents, state, and how many statements each has by status (shipped, pending, planned, rejected, discussed, does), plus code and open conflicts.",
      input: {
        filter: z.string().optional().describe('Matches names and aliases.'),
        all: z.boolean().optional().describe('Include rejected concepts.'),
      },
      run: ({ filter, all }) => {
        const { data, syncedAt } = read(deps, 'knowledgeConcepts', {
          ...(filter && { filter }),
          ...(all && { all }),
        });
        return ok({ concepts: compact(data), syncedAt });
      },
    }),
    tool({
      name: 'knowledge_concept',
      mode: 'read',
      description:
        'One concept now: its current statements grouped shipped, pending and planned (superseded ones left out), its code at HEAD and its conflicts, each citing its source.',
      input: { id: conceptRef },
      run: ({ id }) => {
        const [conceptId] = conceptIds([id]);
        const { data } = read(deps, 'knowledgeConcept', { id: conceptId });
        if (!data)
          throw new Error(`No concept ${id}. knowledge_concepts lists them.`);
        return ok(compact(data));
      },
    }),
    tool({
      name: 'knowledge_history',
      mode: 'read',
      description:
        'How one concept changed, newest first, by release (else by month): statements added, changed (with what they were), ended, planned or rejected, and plans that moved release ("TRV-61: 2.4.0 → 2.5.0").',
      input: { id: conceptRef },
      run: ({ id }) => {
        const [conceptId] = conceptIds([id]);
        return ok(
          compact(read(deps, 'knowledgeHistory', { id: conceptId }).data),
        );
      },
    }),
    tool({
      name: 'knowledge_evidence',
      mode: 'read',
      description:
        "One statement or piece of code evidence, by the id an answer or concept cites: its passage whole with the statement's span, what it superseded or was superseded by, its conflicts and concepts.",
      input: {
        id: z
          .string()
          .min(1)
          .describe('A statement or code id (`statement:…`, `code:…`).'),
      },
      run: ({ id }) => {
        const { data } = read(deps, 'knowledgeEvidence', { id });
        if (!data) {
          throw new Error(
            `No evidence ${id}: it may have changed since it was cited. Ask again with knowledge_ask.`,
          );
        }
        return ok(compact(data));
      },
    }),
    tool({
      name: 'knowledge_conflicts',
      mode: 'read',
      description:
        'Where current sources disagree (two specs, or a spec and the code): each with both quotes, the reason and its state (proposed, confirmed, resolved). Dismissed ones only with `all`.',
      input: {
        conceptId: conceptRef.optional(),
        all: z.boolean().optional().describe('Include dismissed conflicts.'),
      },
      run: ({ conceptId, all }) => {
        const id = conceptId ? conceptIds([conceptId])[0] : undefined;
        return ok({
          conflicts: compact(
            read(deps, 'knowledgeConflicts', {
              ...(id && { conceptId: id }),
              ...(all && { all }),
            }).data,
          ),
        });
      },
    }),
    tool({
      name: 'knowledge_record_answer',
      mode: 'write',
      description:
        'Records an answer the evidence lacks (after no-evidence or evidence-only), shown as recorded with the source you name, so it answers the next person who asks. Say who or what it rests on. Stays in Relay; may wait for approval.',
      input: {
        question: z
          .string()
          .min(1)
          .max(500)
          .describe('The question it answers.'),
        text: z
          .string()
          .min(1)
          .max(2000)
          .describe('The answer, as the person gave it.'),
        concepts: z
          .array(z.string().min(1))
          .min(1)
          .max(10)
          .describe('Concept ids or names it is about.'),
        source: z
          .string()
          .min(1)
          .max(200)
          .describe(
            'Who or what it rests on: "Sofia confirmed in Teams, Nov 4".',
          ),
        status: z
          .enum(['shipped', 'planned', 'rejected'])
          .describe(
            'Whether it is how the product works, a plan, or a rejected idea.',
          ),
      },
      run: ({ question, text, concepts, source, status }, caller) => {
        const body = {
          kind: 'answer' as const,
          question,
          text,
          concepts: conceptIds(concepts),
          source,
          status,
        };
        return writeOrAsk(deps, caller, {
          tool: 'knowledge_record_answer',
          args: { question, text, concepts, source, status },
          call: { mutation: 'knowledgeCorrect', params: { body } },
          summary: `Record an answer to “${question}”`,
        });
      },
    }),
  ];
}
