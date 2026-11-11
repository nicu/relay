// Project docs (docs/plans/doc-sources.md): local only, like a web link
// added in the app (issue-writes/links.ts), and undone by putting the row
// back or taking it away. An issue's and an epic's docs are their web
// links: `issueLinkAdd` and `issueLinkRemove`.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import {
  docTitleOf,
  normalizeDocUrl,
  type ProjectDoc,
} from '../../shared/docs/model';
import type { DocRepository } from '../db/docs';
import type { MutationImpl } from './mutations';

type DocMutationName = Extract<MutationName, `projectDoc${string}`>;

export type DocMutations = {
  [M in DocMutationName]: MutationImpl<MutationParams<M>>;
};

/** Longest title kept for a doc. */
const TITLE_MAX = 200;

export function createDocMutations(deps: {
  docs: DocRepository;
  newId: () => string;
  now: () => number;
}): DocMutations {
  // The row a new doc becomes, made once so redo puts back the same id.
  const newDoc = ({
    project,
    url: typed,
    title,
  }: MutationParams<'projectDocAdd'>): ProjectDoc | null => {
    const url = normalizeDocUrl(typed);
    if (!url)
      throw new Error(
        'A doc is a web address, a file path or a Jira attachment.',
      );
    const key = project.trim().toUpperCase();
    if (deps.docs.projectDocs(key).some((one) => one.url === url)) return null;
    return {
      id: deps.newId(),
      project: key,
      url,
      title: (title?.trim() || docTitleOf(url)).slice(0, TITLE_MAX),
      createdAt: deps.now(),
    };
  };
  const docOf = ({ id }: MutationParams<'projectDocRemove'>) =>
    deps.docs.projectDoc(id);

  return {
    projectDocAdd: {
      run: (params) => {
        const doc = newDoc(params);
        if (doc) deps.docs.putProjectDoc(doc);
      },
      undoable: (params) => {
        const doc = newDoc(params);
        if (!doc) return null;
        return {
          label: `Add doc to ${doc.project}`,
          done: `Added “${doc.title}” to ${doc.project}’s docs`,
          capture: () => () => deps.docs.removeProjectDoc(doc.id),
          apply: () => deps.docs.putProjectDoc(doc),
        };
      },
    },
    projectDocRemove: {
      run: (params) => {
        const doc = docOf(params);
        if (doc) deps.docs.removeProjectDoc(doc.id);
      },
      undoable: (params) => {
        const doc = docOf(params);
        if (!doc) return null;
        return {
          label: `Remove doc from ${doc.project}`,
          done: `Removed “${doc.title}” from ${doc.project}’s docs`,
          capture: () => () => deps.docs.putProjectDoc(doc),
          apply: () => deps.docs.removeProjectDoc(doc.id),
        };
      },
    },
  };
}
