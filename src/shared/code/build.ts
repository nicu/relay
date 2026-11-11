// The code graph from every indexed file's facts (docs/plans/code-index.md
// › Rules): files, symbols, the module graph, calls resolved through
// imports and declared types, routes and the calls that reach them across
// repositories, DI registrations and commands. Pure and deterministic: the
// same facts make the same graph, in the index's worker and in tests.

import {
  aspNetTokens,
  joinPaths,
  matchRoute,
  nextRoute,
  normalizePath,
  urlPath,
  verbOf,
  type RouteKey,
} from './routes';
import type {
  CodeEdge,
  CodeGraph,
  CodeNode,
  EdgeMethod,
  FactSymbol,
  IndexedFile,
} from './types';

/** A file's id: `repo/path`. */
export const fileId = (repo: string, path: string) => `${repo}/${path}`;
/** A symbol's id: `repo/path#Qualified.name`. */
export const symbolId = (repo: string, path: string, qualified: string) =>
  `${repo}/${path}#${qualified}`;
export const routeId = (repo: string, route: RouteKey) =>
  `route:${repo}:${route.verb} ${route.path}`;
export const commandId = (id: string) => `command:${id}`;

/** Names too common to link by name alone: they'd join unrelated code. */
const COMMON = new Set([
  'get',
  'set',
  'has',
  'add',
  'map',
  'run',
  'push',
  'pop',
  'then',
  'catch',
  'find',
  'filter',
  'reduce',
  'forEach',
  'join',
  'split',
  'slice',
  'keys',
  'values',
  'entries',
  'log',
  'error',
  'warn',
  'info',
  'debug',
  'toString',
  'parse',
  'stringify',
  'resolve',
  'reject',
  'emit',
  'on',
  'off',
  'send',
  'close',
  'open',
  'start',
  'stop',
  'delete',
  'update',
  'create',
  'load',
  'save',
  'apply',
  'call',
  'bind',
  'next',
  'test',
  'exec',
  'replace',
  'trim',
  'includes',
  'indexOf',
  'sort',
  'concat',
  'Add',
  'Get',
  'Remove',
  'ToList',
  'Where',
  'Select',
  'First',
  'FirstOrDefault',
  'Any',
  'Count',
  'ToString',
]);

const MODULE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];

interface FileInfo {
  file: IndexedFile;
  id: string;
  /** Top-level declarations by name. */
  top: Map<string, FactSymbol>;
  /** Every declaration by qualified name. */
  byQualified: Map<string, FactSymbol>;
}

interface Target {
  id: string;
  method: EdgeMethod;
}

/** Resolves `./x` from `from` to an indexed file of the same repository. */
function resolveModule(
  from: string,
  specifier: string,
  paths: Map<string, FileInfo>,
): FileInfo | null {
  if (!specifier.startsWith('.')) return null;
  const dir = from.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') dir.pop();
    else dir.push(part);
  }
  const base = dir.join('/');
  const stem = base.replace(/\.(js|jsx|mjs|cjs)$/, '');
  for (const candidate of [
    base,
    ...MODULE_EXTENSIONS.map((ext) => `${stem}${ext}`),
    ...MODULE_EXTENSIONS.map((ext) => `${base}/index${ext}`),
  ]) {
    const found = paths.get(candidate);
    if (found) return found;
  }
  return null;
}

/** Builds the graph of `files` (every linked repository's, at HEAD). */
export function buildCodeGraph(files: readonly IndexedFile[]): CodeGraph {
  const nodes = new Map<string, CodeNode>();
  const edges: CodeEdge[] = [];
  const edgeKeys = new Set<string>();
  const addEdge = (edge: CodeEdge) => {
    if (edge.from === edge.to && edge.kind !== 'calls') return;
    const key = `${edge.from}\n${edge.to}\n${edge.kind}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push(edge);
  };

  // ── Files and symbols ────────────────────────────────────────────
  const repos = new Map<string, Map<string, FileInfo>>();
  /** Per repository: declarations by name, for types and a unique name's match. */
  const byName = new Map<
    string,
    Map<string, { info: FileInfo; symbol: FactSymbol }[]>
  >();
  for (const file of files) {
    const id = fileId(file.repo, file.path);
    const info: FileInfo = { file, id, top: new Map(), byQualified: new Map() };
    let paths = repos.get(file.repo);
    if (!paths) repos.set(file.repo, (paths = new Map()));
    paths.set(file.path, info);
    nodes.set(id, {
      id,
      kind: 'file',
      label: file.path,
      repo: file.repo,
      path: file.path,
    });
    let names = byName.get(file.repo);
    if (!names) byName.set(file.repo, (names = new Map()));
    for (const symbol of file.facts.symbols) {
      if (info.byQualified.has(symbol.qualified)) continue; // an overload
      info.byQualified.set(symbol.qualified, symbol);
      if (!symbol.parent) info.top.set(symbol.name, symbol);
      const sid = symbolId(file.repo, file.path, symbol.qualified);
      nodes.set(sid, {
        id: sid,
        kind: 'symbol',
        label: symbol.qualified,
        repo: file.repo,
        path: file.path,
        line: symbol.line,
        endLine: symbol.endLine,
        symbolKind: symbol.kind,
        signature: symbol.signature,
        ...(symbol.doc ? { doc: symbol.doc } : {}),
        exported: symbol.exported,
      });
      addEdge({
        from: symbol.parent
          ? symbolId(file.repo, file.path, symbol.parent)
          : id,
        to: sid,
        kind: 'contains',
        method: 'exact',
      });
      const list = names.get(symbol.name) ?? [];
      list.push({ info, symbol });
      names.set(symbol.name, list);
    }
  }
  const sid = (info: FileInfo, symbol: FactSymbol) =>
    symbolId(info.file.repo, info.file.path, symbol.qualified);

  /** What `name` exported from `info` is, following re-exports. */
  const exported = (
    info: FileInfo,
    name: string,
    depth = 0,
  ): { info: FileInfo; symbol: FactSymbol } | null => {
    if (depth > 4) return null;
    const qualified = name === 'default' ? info.file.facts.defaultExport : name;
    const own = qualified ? info.byQualified.get(qualified) : undefined;
    if (own) return { info, symbol: own };
    const paths = repos.get(info.file.repo)!;
    for (const entry of info.file.facts.imports) {
      if (!entry.reexport) continue;
      const target = resolveModule(info.file.path, entry.specifier, paths);
      if (!target) continue;
      const named = entry.names.find((one) => one.local === name);
      if (named) return exported(target, named.imported, depth + 1);
      if (entry.all) {
        const found = exported(target, name, depth + 1);
        if (found) return found;
      }
    }
    return null;
  };

  // ── The module graph, and each file's names ──────────────────────
  /** Per file: a local name → what it imports. */
  const scopes = new Map<
    FileInfo,
    Map<string, { target: FileInfo; imported: string | null }>
  >();
  for (const paths of repos.values())
    for (const info of paths.values()) {
      const scope = new Map<
        string,
        { target: FileInfo; imported: string | null }
      >();
      for (const entry of info.file.facts.imports) {
        const target = resolveModule(info.file.path, entry.specifier, paths);
        if (!target) continue;
        addEdge({
          from: info.id,
          to: target.id,
          kind: 'imports',
          method: 'resolved',
          at: { file: info.id, line: entry.line },
        });
        if (entry.reexport) continue;
        for (const { imported, local } of entry.names)
          scope.set(local, { target, imported });
        if (entry.namespace)
          scope.set(entry.namespace, { target, imported: null });
      }
      scopes.set(info, scope);
    }

  /** A type's declaration by name, seen from `info`: its own, imported, or the only one so named. */
  const typeNamed = (
    info: FileInfo,
    name: string,
  ): { info: FileInfo; symbol: FactSymbol; method: EdgeMethod } | null => {
    const own = info.top.get(name) ?? info.byQualified.get(name);
    if (own) return { info, symbol: own, method: 'exact' };
    const imported = scopes.get(info)?.get(name);
    if (imported?.imported) {
      const found = exported(imported.target, imported.imported);
      if (found) return { ...found, method: 'resolved' };
    }
    const all = (byName.get(info.file.repo)?.get(name) ?? []).filter(
      ({ symbol }) =>
        ['class', 'interface', 'enum', 'type'].includes(symbol.kind),
    );
    // C# has no imports by file: a namespace's types are its by name.
    if (all.length === 1)
      return {
        ...all[0],
        method:
          info.file.facts.namespace !== undefined ? 'resolved' : 'name-match',
      };
    return null;
  };

  /** A member of a type, its bases searched too. */
  const memberOf = (
    owner: { info: FileInfo; symbol: FactSymbol },
    name: string,
    depth = 0,
  ): { info: FileInfo; symbol: FactSymbol } | null => {
    const member = owner.info.byQualified.get(
      `${owner.symbol.qualified}.${name}`,
    );
    if (member) return { info: owner.info, symbol: member };
    if (depth > 3) return null;
    for (const base of owner.symbol.bases ?? []) {
      const found = typeNamed(owner.info, base);
      if (found) {
        const inherited = memberOf(found, name, depth + 1);
        if (inherited) return inherited;
      }
    }
    return null;
  };

  /** The class a qualified name is in (itself, when it's a class). */
  const classOf = (info: FileInfo, qualified: string | null) => {
    for (
      let at = qualified;
      at;
      at = info.byQualified.get(at)?.parent ?? null
    ) {
      const symbol = info.byQualified.get(at);
      if (symbol && (symbol.kind === 'class' || symbol.kind === 'interface'))
        return { info, symbol };
    }
    return null;
  };

  /** What a callee as written (`total`, `this.svc.find`, `new:Foo`) names, seen from `from` in `info`. */
  const resolveCallee = (
    info: FileInfo,
    from: string | null,
    callee: string,
  ): Target | null => {
    if (callee.startsWith('new:')) {
      const type = typeNamed(info, callee.slice(4));
      return type
        ? { id: sid(type.info, type.symbol), method: type.method }
        : null;
    }
    const parts = callee.split('.');
    const last = parts[parts.length - 1];
    if (parts[0] === '*') return nameMatch(info, last, true);
    const owner = classOf(info, from);
    if (parts.length === 1) {
      const own = info.top.get(last);
      if (own) return { id: sid(info, own), method: 'exact' };
      const imported = scopes.get(info)?.get(last);
      if (imported?.imported) {
        const found = exported(imported.target, imported.imported);
        if (found)
          return { id: sid(found.info, found.symbol), method: 'resolved' };
      }
      // C#: a method of the same class, called by its name.
      if (owner) {
        const member = memberOf(owner, last);
        if (member)
          return { id: sid(member.info, member.symbol), method: 'exact' };
      }
      return nameMatch(info, last, false);
    }
    // `this.x()`, `this.svc.x()`, `svc.x()`, `ns.x()`, `Type.x()`.
    const head = parts[0] === 'this' ? parts.slice(1) : parts;
    if (parts[0] === 'this' && head.length === 1 && owner) {
      const member = memberOf(owner, last);
      if (member)
        return { id: sid(member.info, member.symbol), method: 'exact' };
    }
    if (head.length === 2) {
      const [receiver] = head;
      // A member with a declared type: `this.svc`, C#'s `_orders`.
      const field = owner?.symbol.members?.find((one) => one.name === receiver);
      if (field) {
        const type = typeNamed(owner!.info, field.type);
        const member = type && memberOf(type, last);
        if (member)
          return { id: sid(member.info, member.symbol), method: 'resolved' };
      }
      const imported = scopes.get(info)?.get(receiver);
      if (imported && imported.imported === null) {
        const found = exported(imported.target, last);
        if (found)
          return { id: sid(found.info, found.symbol), method: 'resolved' };
      }
      if (parts[0] !== 'this') {
        const type = typeNamed(info, receiver);
        const member = type && memberOf(type, last);
        if (member)
          return {
            id: sid(member.info, member.symbol),
            method: type.method === 'exact' ? 'exact' : 'resolved',
          };
      }
    }
    return nameMatch(info, last, true);
  };

  /** The only function or method so named in the repository, if it's not a common name. */
  const nameMatch = (
    info: FileInfo,
    name: string,
    member: boolean,
  ): Target | null => {
    if (name.length < 3 || COMMON.has(name)) return null;
    const all = (byName.get(info.file.repo)?.get(name) ?? []).filter(
      ({ symbol }) =>
        member
          ? symbol.kind === 'method'
          : symbol.kind === 'function' || symbol.kind === 'method',
    );
    return all.length === 1
      ? { id: sid(all[0].info, all[0].symbol), method: 'name-match' }
      : null;
  };

  /** A fact's or call's place in the graph: its declaration, else its file. */
  const fromId = (info: FileInfo, from: string | null) =>
    from && info.byQualified.has(from)
      ? symbolId(info.file.repo, info.file.path, from)
      : info.id;

  // ── Calls ────────────────────────────────────────────────────────
  for (const paths of repos.values())
    for (const info of paths.values())
      for (const call of info.file.facts.calls) {
        const target = resolveCallee(info, call.from, call.callee);
        if (!target) continue;
        const from = fromId(info, call.from);
        if (from === target.id) continue;
        addEdge({
          from,
          to: target.id,
          kind: 'calls',
          method: target.method,
          at: { file: info.id, line: call.line },
        });
      }

  // ── Implementations: bases, and DI registrations ─────────────────
  const implement = (
    base: { info: FileInfo; symbol: FactSymbol },
    impl: { info: FileInfo; symbol: FactSymbol },
    method: EdgeMethod,
    at?: CodeEdge['at'],
  ) => {
    addEdge({
      from: sid(base.info, base.symbol),
      to: sid(impl.info, impl.symbol),
      kind: 'implements',
      method,
      ...(at ? { at } : {}),
    });
    // Each of the base's methods to the implementation's of that name.
    for (const member of base.info.file.facts.symbols) {
      if (member.parent !== base.symbol.qualified) continue;
      const own = memberOf(impl, member.name);
      if (own && own.symbol !== member)
        addEdge({
          from: sid(base.info, member),
          to: sid(own.info, own.symbol),
          kind: 'implements',
          method,
        });
    }
  };
  for (const paths of repos.values())
    for (const info of paths.values()) {
      for (const symbol of info.file.facts.symbols)
        for (const base of symbol.bases ?? []) {
          const found = typeNamed(info, base);
          if (found) implement(found, { info, symbol }, found.method);
        }
      for (const fact of info.file.facts.detected) {
        if (fact.kind !== 'di') continue;
        const base = typeNamed(info, fact.fields.interface ?? '');
        const impl = typeNamed(info, fact.fields.implementation ?? '');
        if (base && impl && base.symbol !== impl.symbol)
          implement(base, impl, 'resolved', { file: info.id, line: fact.line });
      }
    }

  // ── Routes ───────────────────────────────────────────────────────
  const routes: { repo: string; key: RouteKey; id: string }[] = [];
  const addRoute = (
    info: FileInfo,
    key: RouteKey,
    line: number,
    handler: Target | null,
  ) => {
    const id = routeId(info.file.repo, key);
    if (!nodes.has(id)) {
      nodes.set(id, {
        id,
        kind: 'route',
        label: `${key.verb} ${key.path}`,
        repo: info.file.repo,
        path: info.file.path,
        line,
      });
      routes.push({ repo: info.file.repo, key, id });
    }
    if (handler)
      addEdge({
        from: id,
        to: handler.id,
        kind: 'handles',
        method: handler.method,
        at: { file: info.id, line },
      });
  };
  for (const paths of repos.values())
    for (const info of paths.values()) {
      const { facts } = info.file;
      const prefixes = facts.detected.filter(
        (fact) => fact.kind === 'route-prefix',
      );
      for (const fact of facts.detected) {
        if (fact.kind !== 'route') continue;
        const verb =
          (fact.fields.method && verbOf(fact.fields.method)) ?? 'ANY';
        let path = fact.fields.path ?? '';
        const prefix = prefixes.find(
          (one) =>
            one.range && one.range[0] <= fact.line && fact.line <= one.range[1],
        );
        const method = fact.from ? info.byQualified.get(fact.from) : undefined;
        const className = prefix?.from ?? method?.parent;
        // ASP.NET's tokens before the path is normalized (`[id]` is Next.js's parameter).
        const tokens = (text: string) =>
          aspNetTokens(text, className ?? undefined, method?.name);
        path = prefix
          ? joinPaths(tokens(prefix.fields.path ?? ''), tokens(path))
          : normalizePath(tokens(path));
        // Decorated: the method is the handler; else the call's last argument.
        const handler = fact.fields.handler
          ? info.byQualified.has(fact.fields.handler)
            ? {
                id: symbolId(
                  info.file.repo,
                  info.file.path,
                  fact.fields.handler,
                ),
                method: 'exact' as const,
              }
            : resolveCallee(info, fact.from, fact.fields.handler)
          : method && fact.decorates
            ? { id: sid(info, method), method: 'exact' as const }
            : null;
        addRoute(info, { verb, path }, fact.line, handler);
      }
      // Next.js: the file's place is the route.
      const next = nextRoute(info.file.path);
      if (next?.style === 'app') {
        for (const symbol of info.top.values()) {
          const verb = verbOf(symbol.name);
          if (
            verb &&
            symbol.exported &&
            symbol.name === symbol.name.toUpperCase()
          )
            addRoute(info, { verb, path: next.path }, symbol.line, {
              id: sid(info, symbol),
              method: 'exact',
            });
        }
      } else if (next?.style === 'pages' && facts.defaultExport) {
        const symbol = info.byQualified.get(facts.defaultExport);
        if (symbol)
          addRoute(info, { verb: 'ANY', path: next.path }, symbol.line, {
            id: sid(info, symbol),
            method: 'exact',
          });
      }
    }

  // ── Outbound calls, commands ─────────────────────────────────────
  for (const paths of repos.values())
    for (const info of paths.values())
      for (const fact of info.file.facts.detected) {
        const from = fromId(info, fact.from);
        const at = { file: info.id, line: fact.line };
        if (fact.kind === 'http-call') {
          const url = fact.fields.url ?? '';
          const verb =
            (fact.fields.method ? verbOf(fact.fields.method) : null) ??
            fact.fields.verb ??
            'GET';
          // The best route among every repository's, by its literal path.
          let best: { id: string; method: EdgeMethod } | null = null;
          for (const route of routes) {
            const match = matchRoute({ verb, url }, route.key);
            if (
              match &&
              (!best || (best.method === 'name-match' && match === 'resolved'))
            )
              best = { id: route.id, method: match };
          }
          if (best) {
            addEdge({
              from,
              to: best.id,
              kind: 'requests',
              method: best.method,
              at,
            });
            continue;
          }
          const external = /^[a-z]+:\/\//i.test(url)
            ? url
                .replace(/\$\{[^}]*\}/g, ':param')
                .replace(/\{[^}]*\}/g, ':param')
            : urlPath(url);
          const id = `endpoint:${verb} ${external}`;
          if (!nodes.has(id))
            nodes.set(id, {
              id,
              kind: 'endpoint',
              label: `${verb} ${external}`,
            });
          addEdge({ from, to: id, kind: 'requests', method: 'exact', at });
        } else if (
          fact.kind === 'command-run' ||
          fact.kind === 'command-handle'
        ) {
          const command = fact.fields.id;
          if (!command) continue;
          const id = commandId(command);
          if (!nodes.has(id))
            nodes.set(id, { id, kind: 'command', label: command });
          if (fact.kind === 'command-run') {
            addEdge({ from, to: id, kind: 'runs', method: 'exact', at });
            continue;
          }
          const handler = fact.fields.handler
            ? info.byQualified.has(fact.fields.handler)
              ? {
                  id: symbolId(
                    info.file.repo,
                    info.file.path,
                    fact.fields.handler,
                  ),
                  method: 'exact' as const,
                }
              : resolveCallee(info, fact.from, fact.fields.handler)
            : null;
          if (handler)
            addEdge({
              from: id,
              to: handler.id,
              kind: 'handles',
              method: handler.method,
              at,
            });
        }
      }

  return { nodes: [...nodes.values()], edges };
}
