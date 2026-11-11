// The code index's facts (docs/plans/code-index.md): what a parser reads
// out of one file (`FileFacts`, cached by git blob), and the graph built
// from every file of every linked repository (`CodeGraph`). Deterministic:
// each edge says how it was found (`EdgeMethod`), nothing is guessed by a
// model.

/** The grammars the index parses with (a subset of main's tree-sitter ones). */
export type CodeGrammar = 'typescript' | 'tsx' | 'c_sharp';

export type SymbolKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'method'
  | 'constructor'
  | 'property'
  | 'namespace';

/** A declaration in one file, as the parser read it. */
export interface FactSymbol {
  name: string;
  /** `OrdersController.find`; a top-level declaration is its name. */
  qualified: string;
  kind: SymbolKind;
  /** One line, up to the body: `export function total(order: Order): number`. */
  signature: string;
  /** Its doc comment's text, without the comment marks; '' when none. */
  doc: string;
  /** 1-based, inclusive. */
  line: number;
  endLine: number;
  exported: boolean;
  /** The class or interface it's a member of (its qualified name). */
  parent?: string;
  /** A class's fields, properties and constructor parameters with their types: how `this.svc.find()` resolves. */
  members?: { name: string; type: string }[];
  /** A class's base class and interfaces, by name. */
  bases?: string[];
}

/** An import (or re-export) of a module. */
export interface FactImport {
  /** `./total`, `@nestjs/common`. */
  specifier: string;
  /** `{ a as b }`: imported `a`, local `b`. A default import is `default`. */
  names: { imported: string; local: string }[];
  /** `import * as db` */
  namespace?: string;
  /** `export … from`: what it imports it exports again (`export *` is `all`). */
  reexport?: boolean;
  all?: boolean;
  line: number;
}

/** A call as written: `total`, `this.svc.find`, `db.orders.list`, `_orders.Find`. */
export interface FactCall {
  callee: string;
  /** The declaration it's in (qualified); null at a file's top level. */
  from: string | null;
  line: number;
}

/** What a detector found (detectors.ts). */
export type DetectedKind =
  | 'route'
  | 'route-prefix'
  | 'http-call'
  | 'di'
  | 'command-run'
  | 'command-handle';

export interface DetectedFact {
  detector: string;
  kind: DetectedKind;
  line: number;
  /** The declaration it's in (qualified), or the one it decorates. */
  from: string | null;
  /**
   * The detector's captures by name, as text: `method`, `path`, `url`,
   * `interface`, `implementation`, `id`, `handler`.
   */
  fields: Record<string, string>;
  /** `from` is the declaration it decorates (a decorator, an attribute). */
  decorates?: true;
  /** For a `route-prefix`: the lines of the class it prefixes. */
  range?: [number, number];
}

/** Everything read out of one file: cached by its git blob. */
export interface FileFacts {
  symbols: FactSymbol[];
  imports: FactImport[];
  calls: FactCall[];
  detected: DetectedFact[];
  /** C#: its `namespace`, if any. */
  namespace?: string;
  /** The declaration `export default` names (qualified), if any. */
  defaultExport?: string;
}

/** One file of a repository at HEAD, with its facts. */
export interface IndexedFile {
  repo: string;
  path: string;
  facts: FileFacts;
}

// ── The graph ──────────────────────────────────────────────────────────

export type NodeKind = 'file' | 'symbol' | 'route' | 'endpoint' | 'command';

/** A node of the code graph. Ids are readable: `shop/src/a.ts#Orders.find`. */
export interface CodeNode {
  /**
   * `repo/path` (a file), `repo/path#Qualified.name` (a symbol),
   * `route:repo:GET /api/orders/:id`, `endpoint:GET https://…` (a call to
   * nothing indexed), `command:issue.move`.
   */
  id: string;
  kind: NodeKind;
  /** What to call it: a symbol's qualified name, a route's `GET /path`. */
  label: string;
  repo?: string;
  path?: string;
  line?: number;
  endLine?: number;
  symbolKind?: SymbolKind;
  signature?: string;
  doc?: string;
  exported?: boolean;
}

/**
 * How an edge was found: `exact` (the same file, `this`), `resolved`
 * (through an import, a member's declared type, a DI registration, a
 * route's literal path) or `name-match` (only a unique name, or a URL's
 * tail, says so).
 */
export type EdgeMethod = 'exact' | 'resolved' | 'name-match';

export type EdgeKind =
  /** File → symbol, class → member. */
  | 'contains'
  /** File → file. */
  | 'imports'
  /** Symbol → symbol. */
  | 'calls'
  /** Route or command → the symbol that handles it. */
  | 'handles'
  /** Symbol → route or endpoint: an outbound HTTP call. */
  | 'requests'
  /** Symbol → command: `runCommand('id')`. */
  | 'runs'
  /** Interface or base → implementation (a class's bases, a DI registration). */
  | 'implements';

export interface CodeEdge {
  from: string;
  to: string;
  kind: EdgeKind;
  method: EdgeMethod;
  /** Where it's written, `repo/path` and line, when it's one place. */
  at?: { file: string; line: number };
}

export interface CodeGraph {
  nodes: CodeNode[];
  edges: CodeEdge[];
}

// ── Status ─────────────────────────────────────────────────────────────

/** The code index's run, for the title bar's sync list (store `code.status`). */
export interface CodeIndexStatus {
  phase: 'idle' | 'indexing' | 'error';
  /** `Parsing shop · 120 of 900 files`. */
  label: string | null;
  done: number;
  total: number;
  lastRunAt: number | null;
  counts: {
    files: number;
    symbols: number;
    edges: number;
    routes: number;
  } | null;
  error: string | null;
}

export const CODE_INDEX_IDLE: CodeIndexStatus = {
  phase: 'idle',
  label: null,
  done: 0,
  total: 0,
  lastRunAt: null,
  counts: null,
  error: null,
};
