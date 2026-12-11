import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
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

// The grammars the Assistant's outlines use; the package holds dozens more.
const GRAMMARS = ['typescript', 'tsx', 'c_sharp', 'json'];

function keepInPackage(file: string) {
  if (!file) return true;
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
      // the archive: ripgrep's binary, tree-sitter's runtime and grammars.
      // AutoUnpackNativesPlugin adds native addons to this.
      unpack:
        '**/node_modules/{@vscode/ripgrep-*/bin/**,web-tree-sitter/*.wasm,tree-sitter-wasms/out/*.wasm}',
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
  // `npm run publish` uploads what `make` built to a draft release of
  // Relay's public repository (docs/updates.md). Publishing the draft is
  // what reaches users: the app reads the latest published release. Needs
  // GITHUB_TOKEN with write access to the repositories below.
  publishers: [
    // RELEASES_REPO in src/shared/updates.ts, which the app checks.
    new SignedPublisherGitHub({
      repository: { owner: 'nicu', name: 'relay' },
      draft: true,
      prerelease: false,
    }),
    // nicu/relay-releases, where apps up to 1.1.0 look: the first release
    // published here goes there too, so they find it and look here from
    // then on. Removed after that release (docs/updates.md › Moved here).
    new SignedPublisherGitHub({
      repository: { owner: 'nicu', name: 'relay-releases' },
      draft: true,
      prerelease: false,
    }),
  ],
  plugins: [
    // Native .node binaries can't load from inside the asar archive.
    new AutoUnpackNativesPlugin({}),
    new VitePlugin({
      // Each build is named by its entry: `{ name: file }` builds
      // .vite/build/<name>.cjs (Forge's base, `[name].cjs`); a file alone is
      // named after itself. Its config adds only what that build needs:
      // vite.node.config.mts nothing, vite.process.config.mts one file.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.node.config.mts',
          target: 'preload',
        },
        {
          // The MCP stdio bridge, run by dev builds with ELECTRON_RUN_AS_NODE.
          // Packaged builds keep the RunAsNode fuse off and run the same code
          // as `Relay --mcp-bridge` (src/main.ts), so this file only
          // ships inside .vite/ like the rest of the bundle.
          entry: 'src/mcp-bridge.ts',
          config: 'vite.node.config.mts',
          target: 'main',
        },
        {
          // The browser extension's native host (docs/plans/browser-bridge.md),
          // run by dev builds with ELECTRON_RUN_AS_NODE; packaged builds run
          // `Relay --browser-host` instead, as the MCP bridge does.
          entry: 'src/browser-host.ts',
          config: 'vite.node.config.mts',
          target: 'main',
        },
        {
          // The Assistant's utility process, forked by the main process
          // (src/main/assistant/conversations.ts) as .vite/build/assistant-worker.cjs.
          entry: { 'assistant-worker': 'src/main/assistant/worker.ts' },
          config: 'vite.assistant-worker.config.mts',
          target: 'main',
        },
        {
          // Relay's data process, which answers windows' heavy reads, forked
          // by the main process (src/main/features/read-worker.ts) as
          // .vite/build/read-worker.cjs.
          entry: { 'read-worker': 'src/main/reads/worker.ts' },
          config: 'vite.process.config.mts',
          target: 'main',
        },
        {
          // A plugin's utility process, forked once per plugin by the main
          // process (src/main/features/plugins.ts) as .vite/build/plugin-host.cjs.
          entry: { 'plugin-host': 'src/main/plugins/worker.ts' },
          config: 'vite.process.config.mts',
          target: 'main',
        },
        // The plugins Relay ships (examples/), each .vite/build/plugins/<id>.cjs,
        // read by features/plugins.ts and run in their own process: one build
        // each, since each is one file.
        ...Object.entries({
          'status-walk': 'examples/status-walk/index.ts',
          invoice: 'examples/invoice/index.ts',
        }).map(([id, source]) => ({
          entry: { [`plugins/${id}`]: source },
          config: 'vite.process.config.mts',
          target: 'main' as const,
        })),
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
