// Product knowledge from code (docs/plans/product-knowledge.md §4.3, §4.4):
// concepts named by declarations and folders, and the code evidence of what
// the product does (calls, values, flag guards, templates), from git.file
// items. TypeScript, TSX, JavaScript and C# through tree-sitter; JSON
// through tree-sitter too; YAML, `.env` and template files read here.
//
// The extractors run wherever the projection runs (main, or the indexer's
// utility process): loading is async and needs no Electron, and once loaded
// they're synchronous and pure, with a memo by blob sha.

import type {
  CodeLinker,
  ConceptCandidate,
  ItemExtractor,
  ItemOutput,
  PassageDraft,
} from '../../../shared/knowledge/types';
import { byCodeUnits } from '../../../shared/knowledge/hash';
import { parserFor } from '../../tree-sitter/grammars';
import type { Parser } from 'web-tree-sitter';
import { readEnv, readJson, readYaml } from './config';
import { readCSharp } from './csharp';
import { NO_FACTS, type FileFacts } from './facts';
import { codeConcepts } from './linker';
import { readTypeScript } from './typescript';
import { conceptName, folderName } from './words';

/** Files over this many bytes are skipped: generated or vendored, not read by people. */
const MAX_BYTES = 256 * 1024;

/** How many files' facts the memo keeps. */
const MEMO = 4096;

type FileKind =
  | 'typescript'
  | 'tsx'
  | 'csharp'
  | 'json'
  | 'appsettings'
  | 'yaml'
  | 'env'
  | 'template';

const CODE: ReadonlySet<FileKind> = new Set(['typescript', 'tsx', 'csharp']);

const TEMPLATE_EXTENSIONS =
  /\.(hbs|handlebars|mjml|liquid|cshtml|razor|html)$/i;

/** JSON and YAML that configure tools, not the product. */
const TOOLING =
  /^(package(-lock)?|npm-shrinkwrap|composer|tsconfig(\..*)?|jsconfig(\..*)?|launchSettings|global|\.?eslintrc|\.?prettierrc|\.?babelrc|pnpm-lock|pnpm-workspace|renovate|lerna|nx|turbo|vercel|biome|deno)\.(json|ya?ml)$|\.(schema|min)\.json$/i;

/** What kind of file `path` is, or null for one knowledge doesn't read. */
export function fileKind(path: string): FileKind | null {
  const segments = path.split('/');
  const base = segments[segments.length - 1];
  if (/^\.env(\..+)?$|\.env$/i.test(base)) return 'env';
  // Dot folders (.github, .vscode) and dependencies hold tooling.
  if (
    segments
      .slice(0, -1)
      .some((one) => one.startsWith('.') || one === 'node_modules')
  )
    return null;
  if (TEMPLATE_EXTENSIONS.test(base) && /template|e-?mail|mail/i.test(path))
    return 'template';
  if (/\.min\.js$/i.test(base)) return null;
  if (/\.(ts|mts|cts)$/i.test(base)) return 'typescript';
  if (/\.(tsx|jsx|js|mjs|cjs)$/i.test(base)) return 'tsx';
  if (/\.cs$/i.test(base)) return 'csharp';
  if (TOOLING.test(base)) return null;
  if (/^appsettings(\..+)?\.json$/i.test(base)) return 'appsettings';
  if (/\.json$/i.test(base)) return 'json';
  if (/\.ya?ml$/i.test(base)) return 'yaml';
  return null;
}

/** Whether `text` is over the size cap, counting UTF-8 bytes only when it could be. */
function tooBig(text: string): boolean {
  if (text.length > MAX_BYTES) return true;
  if (text.length * 3 <= MAX_BYTES) return false;
  return new TextEncoder().encode(text).length > MAX_BYTES;
}

interface Parsers {
  typescript: Parser;
  tsx: Parser;
  c_sharp: Parser;
  json: Parser;
}

/** A file's facts, from its text alone. */
function read(parsers: Parsers, kind: FileKind, text: string): FileFacts {
  if (kind === 'yaml') return { ...NO_FACTS, evidence: readYaml(text) };
  if (kind === 'env') return { ...NO_FACTS, evidence: readEnv(text) };
  if (kind === 'template') return NO_FACTS;
  const parser =
    kind === 'csharp'
      ? parsers.c_sharp
      : kind === 'json' || kind === 'appsettings'
        ? parsers.json
        : parsers[kind];
  const tree = parser.parse(text);
  if (!tree) return NO_FACTS;
  try {
    if (kind === 'csharp') return readCSharp(tree.rootNode);
    if (kind === 'json' || kind === 'appsettings')
      return {
        ...NO_FACTS,
        evidence: readJson(tree.rootNode, kind === 'appsettings'),
      };
    return readTypeScript(tree.rootNode);
  } finally {
    tree.delete();
  }
}

/** A template file's name: `emails/travel-protection-policy.mjml` → travel-protection-policy. */
const templateName = (path: string) =>
  (path.split('/').pop() ?? path).replace(/\.[^.]+$/, '');

function candidatesOf(
  repo: string,
  path: string,
  facts: FileFacts,
): ConceptCandidate[] {
  const out = new Map<string, ConceptCandidate>();
  const add = (candidate: ConceptCandidate) =>
    out.set(
      `${candidate.origin}\0${candidate.name}\0${candidate.path}`,
      candidate,
    );
  for (const { name, kind } of facts.declared) {
    const words = conceptName(name, kind);
    if (words)
      add({ name: words, origin: 'identifier', path: `${repo}:${path}` });
  }
  const folders = path.split('/').slice(0, -1);
  folders.forEach((segment, index) => {
    const name = folderName(segment);
    if (name)
      add({
        name,
        origin: 'folder',
        path: `${repo}:${folders.slice(0, index + 1).join('/')}/**`,
      });
  });
  return [...out.values()].sort(
    (a, b) =>
      byCodeUnits(a.name, b.name) ||
      byCodeUnits(a.origin, b.origin) ||
      byCodeUnits(a.path ?? '', b.path ?? ''),
  );
}

/**
 * Loads the grammars once, then gives the code extractors: `knowledge.code`
 * reads git.file items, `knowledge.code-concepts` ties what it found to
 * concepts.
 */
export async function createCodeExtractors(): Promise<{
  items: ItemExtractor[];
  code: CodeLinker[];
}> {
  const [typescript, tsx, c_sharp, json] = await Promise.all([
    parserFor('typescript'),
    parserFor('tsx'),
    parserFor('c_sharp'),
    parserFor('json'),
  ]);
  const parsers: Parsers = { typescript, tsx, c_sharp, json };

  // Equal blobs read the same: the memo is keyed by what decides the facts.
  const memo = new Map<string, FileFacts>();
  const factsOf = (kind: FileKind, blob: string, text: string) => {
    const key = `${kind}\0${blob}\0${text.length}`;
    let facts = memo.get(key);
    if (!facts) {
      try {
        facts = read(parsers, kind, text);
      } catch {
        // A file the readers can't follow says nothing, rather than stopping the projection.
        facts = NO_FACTS;
      }
      if (memo.size >= MEMO) memo.delete(memo.keys().next().value!);
      memo.set(key, facts);
    }
    return facts;
  };

  const code: ItemExtractor = {
    id: 'knowledge.code',
    version: 1,
    kinds: ['git.file'],
    extract(item): ItemOutput {
      if (item.kind !== 'git.file') return {};
      if ((item.content as { deleted?: boolean }).deleted) return {};
      const { repo, rev, path, blob, text } = item.content;
      const kind = fileKind(path);
      if (!kind || tooBig(text)) return {};
      if (kind === 'template')
        return {
          code: [
            {
              repo,
              rev,
              path,
              line: 1,
              symbol: null,
              kind: 'template',
              detail: templateName(path),
            },
          ],
        };

      const facts = factsOf(kind, blob, text);
      const output: ItemOutput = {
        code: facts.evidence.map((fact) => ({ repo, rev, path, ...fact })),
      };
      if (!CODE.has(kind)) return output;

      output.candidates = candidatesOf(repo, path, facts);
      const locators = new Set<string>();
      const passages: PassageDraft[] = [];
      for (const { symbol, text: words } of facts.docs) {
        const locator = `symbol:${symbol}`;
        if (locators.has(locator)) continue;
        locators.add(locator);
        passages.push({
          locator,
          kind: 'code-comment',
          headingPath: [],
          text: words,
          author: null,
          writtenAt: item.occurredAt,
        });
      }
      output.passages = passages;
      return output;
    },
  };

  return { items: [code], code: [codeConcepts] };
}
