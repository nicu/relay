// A built-in plugin's code, as the build wrote it beside main
// (.vite/build/plugins/<id>.cjs, forge.config.mts). Its own module so the
// headless test app, which has no build, gives the code it built instead.

import { readFileSync } from 'node:fs';
import path from 'node:path';

export const builtPluginCode = (id: string) =>
  readFileSync(path.join(__dirname, 'plugins', `${id}.cjs`), 'utf8');
