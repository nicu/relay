import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { PublisherGitHub } from '@electron-forge/publisher-github';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import { RELEASE_PUBLIC_KEYS } from './src/shared/updates';
import {
  addReleaseManifests,
  checkRelease,
  loadSigningKey,
  publicKeyBase64,
  signingPlan,
} from './src/main/updates/sign';

/**
 * The GitHub publisher, refusing to upload a release whose manifest isn't
 * signed by a key in RELEASE_PUBLIC_KEYS or whose files differ from it,
 * however publish was started (docs/updates.md › Signing).
 */
class SignedPublisherGitHub extends PublisherGitHub {
  override async publish(options: Parameters<PublisherGitHub['publish']>[0]) {
    await checkRelease(options.makeResults, RELEASE_PUBLIC_KEYS, process.env);
    return super.publish(options);
  }
}

/** `electron-forge publish` (or `release`) runs in a subcommand of its own. */
const publishing =
  process.env.RELAY_PUBLISHING === '1' ||
  /electron-forge-(publish|release)\.[cm]?js$/.test(process.argv[1] ?? '');

/**
 * After make: each platform's `release-<platform>-<arch>.json` and, with the
 * release key, its signature. Publishing without a key stops here unless
 * RELAY_UNSIGNED=1 says so.
 */
async function signMade<
  Made extends Parameters<typeof addReleaseManifests>[0][number],
>(results: Made[]) {
  const plan = signingPlan(process.env, publishing);
  if (plan.kind === 'refuse') throw new Error(plan.message);
  if (plan.kind === 'unsigned') {
    if (plan.loud)
      console.warn(
        '\n!!! RELAY_UNSIGNED=1: this release is NOT signed. Apps holding a release key will refuse to install it. !!!\n',
      );
    return addReleaseManifests(results, null);
  }
  const key = loadSigningKey(
    readFileSync(plan.keyFile, 'utf8'),
    plan.passphrase,
  );
  const listed = publicKeyBase64(key);
  if (!RELEASE_PUBLIC_KEYS.includes(listed))
    throw new Error(
      `The release key's public key isn't in RELEASE_PUBLIC_KEYS (src/shared/updates.ts), so apps would refuse this release. Add ${listed} first.`,
    );
  return addReleaseManifests(results, key);
}

// The Vite plugin bundles everything into .vite/, except modules Vite must
// leave external: native addons, and the Assistant worker's modules that load
// files beside their own code (the ripgrep binary, .wasm files). Those, and
// only those, ship from node_modules.
const RUNTIME_MODULES = [
  '@napi-rs/keyring',
  '@vscode/ripgrep',
  'web-tree-sitter',
  'tree-sitter-wasms',
];

// The Built-in provider's runtime (docs/plans/builtin-model.md): node-llama-cpp
// is ESM that finds its native binaries (@node-llama-cpp/<platform>, only
// this platform's installed) beside its own code, so it ships from
// node_modules with every package it needs at run time.
const MODEL_RUNTIME = 'node-llama-cpp';

/**
 * A package's runtime dependencies, transitively, as node_modules paths
 * ('/node_modules/a/b', forward slashes as the packager's ignore sees them).
 */
function runtimeClosure(name: string) {
  // Forge loads this file through jiti, whose import.meta.dirname has forward
  // slashes on Windows while path.dirname gives backslashes: resolve it, or
  // the walk below never meets the root and spins at the drive's root.
  const root = path.resolve(import.meta.dirname);
  const found = new Set<string>();
  const visit = (dependency: string, from: string) => {
    // Node's lookup: the nearest node_modules holding it, up to the root.
    let dir = from;
    for (;;) {
      const candidate = path.join(dir, 'node_modules', dependency);
      if (existsSync(path.join(candidate, 'package.json'))) {
        const relative = `/${path.relative(root, candidate).split(path.sep).join('/')}`;
        if (found.has(relative)) return;
        found.add(relative);
        const manifest = JSON.parse(
          readFileSync(path.join(candidate, 'package.json'), 'utf8'),
        ) as {
          dependencies?: Record<string, string>;
          optionalDependencies?: Record<string, string>;
        };
        for (const next of Object.keys({
          ...manifest.dependencies,
          ...manifest.optionalDependencies,
        }))
          visit(next, candidate);
        return;
      }
      // Not installed (another platform's optional package): skip it.
      if (dir === root || path.dirname(dir) === dir) return;
      dir = path.dirname(dir);
    }
  };
  visit(name, root);
  return [...found];
}

const MODEL_RUNTIME_PATHS = runtimeClosure(MODEL_RUNTIME);

/**
 * llama.cpp's source, for building on the user's computer, which Relay
 * never does (`build: 'never'`, builtin/model.ts); and its source maps.
 */
const notShipped = (file: string) =>
  (file.startsWith(`/node_modules/${MODEL_RUNTIME}/`) &&
    file.endsWith('.map')) ||
  file.startsWith(`/node_modules/${MODEL_RUNTIME}/llama/gitRelease.bundle`);

// The grammars the Assistant's outlines and product knowledge's code
// extractors use (src/main/knowledge/code/); the package holds dozens more.
const GRAMMARS = ['typescript', 'tsx', 'c_sharp', 'json'];

function keepInPackage(file: string) {
  if (!file) return true;
  if (notShipped(file)) return false;
  // The model runtime's packages, and the scope folders holding some.
  if (
    MODEL_RUNTIME_PATHS.some(
      (dir) =>
        file === dir ||
        file.startsWith(`${dir}/`) ||
        dir.startsWith(`${file}/`),
    )
  )
    return true;
  if (file.startsWith('/.vite') || file === '/package.json') return true;
  if (file === '/node_modules') return true;
  // Scope folders that hold one (@napi-rs, @vscode).
  if (
    RUNTIME_MODULES.some(
      (name) => file === `/node_modules/${name.split('/')[0]}`,
    )
  )
    return true;
  if (file.startsWith('/node_modules/tree-sitter-wasms/')) {
    const rest = file.slice('/node_modules/tree-sitter-wasms/'.length);
    return (
      rest === 'package.json' ||
      rest === 'out' ||
      GRAMMARS.some((name) => rest === `out/tree-sitter-${name}.wasm`)
    );
  }
  // web-tree-sitter's debug build and source maps aren't needed.
  if (file.startsWith('/node_modules/web-tree-sitter/')) {
    return !file.endsWith('.map') && !file.includes('/debug');
  }
  // The keyring loads its prebuilt binary from a sibling platform package
  // (@napi-rs/keyring-darwin-arm64, ...); ripgrep likewise
  // (@vscode/ripgrep-darwin-arm64, ...).
  return RUNTIME_MODULES.some((name) =>
    file.startsWith(`/node_modules/${name}`),
  );
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: {
      // Executables and the files .wasm loaders read can't run from inside
      // the archive: ripgrep's binary, tree-sitter's runtime and grammars;
      // and the model runtime with all it imports, since its native addon
      // loads the libraries and Metal shaders beside it, and ESM resolves
      // its imports from where it is. AutoUnpackNativesPlugin adds native
      // addons to this.
      unpack: `**/node_modules/{@vscode/ripgrep-*/bin/**,web-tree-sitter/*.wasm,tree-sitter-wasms/out/*.wasm,${MODEL_RUNTIME_PATHS.map((dir) => `${dir.slice('/node_modules/'.length)}/**`).join(',')}}`,
    },
    name: 'Relay',
    executableName: 'Relay',
    appBundleId: 'com.nicuciocan.relay',
    // Electron Packager appends .icns (macOS) or .ico (Windows). On macOS it
    // also compiles icon.icon (Icon Composer's, for macOS 26 and later) with Xcode 26+'s actool, keeping icon.icns for older macOS.
    icon: 'assets/icons/icon',
    ignore: (file) => !keepInPackage(file),
  },
  rebuildConfig: {},
  hooks: {
    postMake: (_config, results) => signMade(results),
    // Packaging rewrites Electron's Info.plist (name, bundle id, icon), which
    // breaks its signature, and macOS then refuses the keychain ("invalid
    // Info.plist"). With no Developer ID to sign with, sign the finished app
    // ad-hoc so its signature is whole again. Runs after the fuses flip.
    postPackage: async (_config, { platform, outputPaths }) => {
      if (platform !== 'darwin') return;
      for (const dir of outputPaths) {
        for (const name of readdirSync(dir)) {
          if (!name.endsWith('.app')) continue;
          execFileSync('codesign', [
            '--force',
            '--deep',
            '--sign',
            '-',
            path.join(dir, name),
          ]);
        }
      }
    },
  },
  makers: [
    new MakerSquirrel({
      name: 'Relay',
      setupIcon: 'assets/icons/icon.ico',
    }),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({ options: { icon: 'assets/icons/icon.png' } }),
    new MakerDeb({ options: { icon: 'assets/icons/icon.png' } }),
  ],
  // `npm run publish` uploads what `make` built to a draft release of the
  // public releases repository (no source there, only releases and issues;
  // docs/updates.md). Publishing the draft is what reaches users: the app
  // reads the latest published release. Needs GITHUB_TOKEN with write access
  // to that repository.
  publishers: [
    new SignedPublisherGitHub({
      // RELEASES_REPO in src/shared/updates.ts, which the app checks.
      repository: { owner: 'nicu', name: 'relay-releases' },
      draft: true,
      prerelease: false,
    }),
  ],
  plugins: [
    // Native .node binaries can't load from inside the asar archive.
    new AutoUnpackNativesPlugin({}),
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.mts',
          target: 'preload',
        },
        {
          // The MCP stdio bridge, run by dev builds with ELECTRON_RUN_AS_NODE.
          // Packaged builds keep the RunAsNode fuse off and run the same code
          // as `Relay --mcp-bridge` (src/main.ts), so this file only
          // ships inside .vite/ like the rest of the bundle.
          entry: 'src/mcp-bridge.ts',
          config: 'vite.mcp-bridge.config.mts',
          target: 'main',
        },
        {
          // The browser extension's native host (docs/plans/browser-bridge.md),
          // run by dev builds with ELECTRON_RUN_AS_NODE; packaged builds run
          // `Relay --browser-host` instead, as the MCP bridge does.
          entry: 'src/browser-host.ts',
          config: 'vite.browser-host.config.mts',
          target: 'main',
        },
        {
          // The Assistant's utility process, forked by the main process
          // (src/main/assistant/conversations.ts) as .vite/build/assistant-worker.cjs.
          entry: 'src/main/assistant/worker.ts',
          config: 'vite.assistant-worker.config.mts',
          target: 'main',
        },
        {
          // Product knowledge's utility process, forked by the main process
          // (src/main/features/knowledge.ts) as .vite/build/knowledge-worker.cjs.
          entry: 'src/main/knowledge/worker.ts',
          config: 'vite.knowledge-worker.config.mts',
          target: 'main',
        },
        {
          // Relay's data process, which answers windows' heavy reads, forked
          // by the main process (src/main/features/read-worker.ts) as
          // .vite/build/read-worker.cjs.
          entry: 'src/main/reads/worker.ts',
          config: 'vite.read-worker.config.mts',
          target: 'main',
        },
        {
          // A plugin's utility process, forked once per plugin by the main
          // process (src/main/features/plugins.ts) as .vite/build/plugin-host.cjs.
          entry: 'src/main/plugins/worker.ts',
          config: 'vite.plugin-host.config.mts',
          target: 'main',
        },
        {
          // The built-in plugins (src/plugins/), each .vite/build/plugins/<id>.cjs,
          // read by features/plugins.ts and run in their own process.
          entry: { 'worklogs-csv': 'src/plugins/worklogs-csv/index.ts' },
          config: 'vite.plugins.config.mts',
          target: 'main',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.mts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
      // The renderer is served from app:// (src/main/windows/app-url.ts), so
      // file:// pages need none of their extra privileges.
      [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
    }),
  ],
};

export default config;
