import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

// The Vite plugin bundles everything into .vite/, except modules Vite must
// leave external (native addons). Those, and only those, ship from node_modules.
const RUNTIME_MODULES = ['@napi-rs/keyring'];

function keepInPackage(file: string) {
  if (!file) return true;
  if (file.startsWith('/.vite') || file === '/package.json') return true;
  if (file === '/node_modules' || file === '/node_modules/@napi-rs')
    return true;
  // The keyring loads its prebuilt binary from a sibling platform package
  // (@napi-rs/keyring-darwin-arm64, ...).
  return RUNTIME_MODULES.some((name) =>
    file.startsWith(`/node_modules/${name}`),
  );
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    name: 'JiraAssistant',
    executableName: 'JiraAssistant',
    appBundleId: 'com.nicuciocan.jiraassistant',
    // Electron Packager appends .icns (macOS) or .ico (Windows).
    icon: 'assets/icons/icon',
    ignore: (file) => !keepInPackage(file),
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({
      name: 'JiraAssistant',
      setupIcon: 'assets/icons/icon.ico',
    }),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({ options: { icon: 'assets/icons/icon.png' } }),
    new MakerDeb({ options: { icon: 'assets/icons/icon.png' } }),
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
          // as `JiraAssistant --mcp-bridge` (src/main.ts), so this file only
          // ships inside .vite/ like the rest of the bundle.
          entry: 'src/mcp-bridge.ts',
          config: 'vite.mcp-bridge.config.mts',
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
    }),
  ],
};

export default config;
