// tree-sitter's runtime and grammars, loaded once per process: the
// Assistant's outline tool and product knowledge's code extractors both
// parse with it. No Electron: it runs in main, a utility process or a test.

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Language, Parser } from 'web-tree-sitter';
import { upgradeDylink } from './dylink';

const require = createRequire(import.meta.url);

/**
 * Grammars from `tree-sitter-wasms` that Relay parses with. Not YAML: its
 * grammar's external scanner needs C++ runtime symbols web-tree-sitter
 * doesn't provide, so it loads and then fails on the first parse.
 */
export type Grammar = 'typescript' | 'tsx' | 'c_sharp' | 'json';

/** Wasm files resolved from node_modules, so dev and packaged builds find them. */
const wasm = (request: string) => readFile(require.resolve(request));

let ready: Promise<void> | undefined;
const parsers = new Map<Grammar, Promise<Parser>>();

/** The runtime, started once; tried again on the next call if it failed. */
function init(): Promise<void> {
  ready ??= wasm('web-tree-sitter/web-tree-sitter.wasm').then((bytes) =>
    Parser.init({ wasmBinary: bytes }),
  );
  ready.catch(() => (ready = undefined));
  return ready;
}

/** One parser per grammar, kept; tried again on the next call if it failed. */
export function parserFor(grammar: Grammar): Promise<Parser> {
  let parser = parsers.get(grammar);
  if (!parser) {
    parser = init()
      .then(() => wasm(`tree-sitter-wasms/out/tree-sitter-${grammar}.wasm`))
      .then((bytes) => Language.load(upgradeDylink(bytes)))
      .then((language) => new Parser().setLanguage(language));
    parsers.set(grammar, parser);
    parser.catch(() => parsers.delete(grammar));
  }
  return parser;
}
