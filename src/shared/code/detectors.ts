// Detectors as data (docs/plans/code-index.md › Detectors): a tree-sitter
// query and what its captures mean, so a plugin can add one without code.
// The extractor (src/main/code/extract.ts) runs each on the files of its
// grammars and keeps every match as a `DetectedFact`.
//
// Captures, by name (one starting with `_` is only for predicates):
// - `@method`: a name saying the HTTP verb (`get`, `HttpPost`, `MapGet`,
//   `GetAsync`), read by `verbOf`. Without it the verb is `verb`, or a
//   fetch's `{ method: 'POST' }` in `@args`, else `GET`.
// - `@path` (a route or prefix), `@url` (a call), `@id` (a command),
//   `@interface` and `@implementation` (a DI registration): text, unquoted.
// - `@args`: the call's arguments: its last one is the handler (a name, or
//   an inline function, which becomes a symbol of its own).
// - `@target`: a decorator or attribute: the declaration it decorates is
//   the fact's `from` (a controller method, a class).

import { canonicalJson, stableHash } from '../knowledge/hash';
import type { CodeGrammar, DetectedKind } from './types';

export interface Detector {
  id: string;
  kind: DetectedKind;
  /** What it finds, for the plan and Settings: `Express-style routes`. */
  label: string;
  grammars: readonly CodeGrammar[];
  query: string;
  /** The verb when no capture says it. */
  verb?: string;
}

const TS: readonly CodeGrammar[] = ['typescript', 'tsx'];
const CS: readonly CodeGrammar[] = ['c_sharp'];

const STRING_OR_TEMPLATE =
  '[(string (string_fragment) @url) (template_string) @url]';

export const DETECTORS: readonly Detector[] = [
  // ── Routes ────────────────────────────────────────────────────────
  {
    id: 'express-route',
    kind: 'route',
    label: "Express and Fastify routes: app.get('/path', handler)",
    grammars: TS,
    query: `(call_expression
      function: (member_expression
        object: (_) @_object
        property: (property_identifier) @method)
      arguments: (arguments . (string (string_fragment) @path)) @args
      (#match? @method "^(get|post|put|patch|delete|all|head|options)$")
      (#match? @_object "(^|\\\\.)(app|router|server|fastify|api|routes|route)$"))`,
  },
  {
    id: 'nest-controller',
    kind: 'route-prefix',
    label: "Nest controllers: @Controller('prefix')",
    grammars: TS,
    query: `(decorator (call_expression
      function: (identifier) @_name
      arguments: (arguments . (string (string_fragment) @path)))
      (#eq? @_name "Controller")) @target`,
  },
  {
    id: 'nest-route',
    kind: 'route',
    label: "Nest handlers: @Get(':id')",
    grammars: TS,
    query: `(decorator (call_expression
      function: (identifier) @method
      arguments: (arguments) @args)
      (#match? @method "^(Get|Post|Put|Patch|Delete|All|Head|Options)$")) @target`,
  },
  {
    id: 'aspnet-controller',
    kind: 'route-prefix',
    label: 'ASP.NET controllers: [Route("api/[controller]")]',
    grammars: CS,
    query: `(attribute
      name: (identifier) @_name
      (attribute_argument_list . (attribute_argument (string_literal) @path))
      (#eq? @_name "Route")) @target`,
  },
  {
    id: 'aspnet-action',
    kind: 'route',
    label: 'ASP.NET actions: [HttpGet("{id}")]',
    grammars: CS,
    query: `(attribute
      name: (identifier) @method
      (attribute_argument_list . (attribute_argument (string_literal) @path))?
      (#match? @method "^Http(Get|Post|Put|Patch|Delete|Head|Options)$")) @target`,
  },
  {
    id: 'aspnet-minimal',
    kind: 'route',
    label: 'ASP.NET minimal APIs: app.MapGet("/path", handler)',
    grammars: CS,
    query: `(invocation_expression
      function: (member_access_expression name: (identifier) @method)
      arguments: (argument_list . (argument (string_literal) @path)) @args
      (#match? @method "^Map(Get|Post|Put|Patch|Delete)$"))`,
  },
  // ── Outbound HTTP ─────────────────────────────────────────────────
  {
    id: 'fetch',
    kind: 'http-call',
    label: "fetch('/path', { method })",
    grammars: TS,
    query: `(call_expression
      function: (identifier) @_name
      arguments: (arguments . ${STRING_OR_TEMPLATE}) @args
      (#eq? @_name "fetch"))`,
  },
  {
    id: 'axios',
    kind: 'http-call',
    label: "axios.get('/path'), this.http.post(…)",
    grammars: TS,
    query: `(call_expression
      function: (member_expression
        object: (_) @_object
        property: (property_identifier) @method)
      arguments: (arguments . ${STRING_OR_TEMPLATE})
      (#match? @method "^(get|post|put|patch|delete)$")
      (#match? @_object "(^|\\\\.)(axios|http|httpClient|api|client)$"))`,
  },
  {
    id: 'http-client',
    kind: 'http-call',
    label: 'HttpClient: client.GetAsync("api/path")',
    grammars: CS,
    query: `(invocation_expression
      function: (member_access_expression
        name: [(identifier) @method (generic_name (identifier) @method)])
      arguments: (argument_list . (argument [(string_literal) (interpolated_string_expression)] @url))
      (#match? @method "^(Get|Post|Put|Patch|Delete)(Async|FromJsonAsync|AsJsonAsync)$"))`,
  },
  // ── Dependency injection ──────────────────────────────────────────
  {
    id: 'aspnet-di',
    kind: 'di',
    label: 'services.AddScoped<IFoo, Foo>()',
    grammars: CS,
    query: `(invocation_expression
      function: (member_access_expression
        name: (generic_name
          (identifier) @_name
          (type_argument_list . (_) @interface . (_) @implementation)))
      (#match? @_name "^Add(Scoped|Singleton|Transient)$"))`,
  },
  {
    id: 'nest-provider',
    kind: 'di',
    label: 'Nest providers: { provide: Foo, useClass: SqlFoo }',
    grammars: TS,
    query: `(object
      (pair key: (property_identifier) @_provide value: (_) @interface)
      (pair key: (property_identifier) @_use value: (identifier) @implementation)
      (#eq? @_provide "provide")
      (#eq? @_use "useClass"))`,
  },
  // ── Relay-style commands ──────────────────────────────────────────
  {
    id: 'run-command',
    kind: 'command-run',
    label: "runCommand('id'), commands.run('id')",
    grammars: TS,
    query: `(call_expression
        function: (identifier) @_name
        arguments: (arguments . (string (string_fragment) @id))
        (#eq? @_name "runCommand"))
      (call_expression
        function: (member_expression
          object: (_) @_object
          property: (property_identifier) @_name)
        arguments: (arguments . (string (string_fragment) @id))
        (#match? @_object "(^|\\\\.)commands$")
        (#eq? @_name "run"))`,
  },
  {
    id: 'command-handler',
    kind: 'command-handle',
    label: "commands.handle('id', handler)",
    grammars: TS,
    query: `(call_expression
      function: (member_expression
        object: (_) @_object
        property: (property_identifier) @_name)
      arguments: (arguments . (string (string_fragment) @id)) @args
      (#match? @_object "(^|\\\\.)commands$")
      (#eq? @_name "handle"))`,
  },
];

/** The detectors' identity: a change to any makes every file parse again. */
export function detectorsKey(detectors: readonly Detector[]): string {
  return stableHash(canonicalJson(detectors));
}
