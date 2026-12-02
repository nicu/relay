// The built-in plugins' code for the headless test app, built from source as
// forge.config.mts builds them (vite.process.config.mts: one CommonJS file
// each, nothing left outside), in memory, once per test run.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { build, type Rollup } from 'vite';

const built = new Map<string, Promise<string>>();

/** Its entry: index.ts, or a plain index.js (status walk). */
const sourceOf = (id: string) => {
  const ts = path.resolve(__dirname, '../../examples', id, 'index.ts');
  return existsSync(ts) ? ts : ts.replace(/\.ts$/, '.js');
};

async function buildOne(id: string): Promise<string> {
  const output = (await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: sourceOf(id),
        formats: ['cjs'],
        fileName: () => `${id}.cjs`,
      },
      rollupOptions: {
        output: { codeSplitting: false, exports: 'named' },
      },
    },
  })) as Rollup.RollupOutput | Rollup.RollupOutput[];
  const [first] = Array.isArray(output) ? output : [output];
  const chunk = first.output.find((part) => part.type === 'chunk');
  if (!chunk) throw new Error(`Building the plugin ${id} wrote no code.`);
  return chunk.code;
}

/** Each plugin's code by id, built (or kept from an earlier build). */
export async function builtPlugins(
  ids: readonly string[],
): Promise<Map<string, string>> {
  const codes = await Promise.all(
    ids.map((id) => {
      if (!built.has(id)) built.set(id, buildOne(id));
      return built.get(id)!;
    }),
  );
  return new Map(ids.map((id, index) => [id, codes[index]]));
}
