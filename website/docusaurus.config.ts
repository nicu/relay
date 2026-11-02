// Relay's docs site (docs/plans/docs-site.md): the Guide at `/`, for people
// using Relay, and the Plugin guide at `/plugins`, for people extending it.
// Published on the public releases repository's Pages (docs/updates.md); the
// source stays private, so nothing here links into it.

import type * as Preset from '@docusaurus/preset-classic';
import type { Config } from '@docusaurus/types';
import { themes as prismThemes } from 'prism-react-renderer';

const config: Config = {
  title: 'Relay',
  tagline: 'Jira, offline first, on your desktop',
  favicon: 'img/icon.png',

  url: 'https://nicu.github.io',
  baseUrl: '/relay-releases/',
  organizationName: 'nicu',
  projectName: 'relay-releases',
  // `npm run deploy` pushes the built site to this branch of the releases
  // repository; its Pages serve it.
  deploymentBranch: 'gh-pages',
  trailingSlash: false,

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  // `.md` is plain Markdown (the generated pages hold `<`, `{`), `.mdx` is MDX.
  markdown: { format: 'detect', hooks: { onBrokenMarkdownLinks: 'throw' } },

  i18n: { defaultLocale: 'en', locales: ['en'] },

  presets: [
    [
      'classic',
      {
        docs: {
          path: 'guide',
          routeBasePath: '/',
          sidebarPath: './sidebars.ts',
        },
        blog: false,
        theme: { customCss: './src/css/custom.css' },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'plugins',
        path: 'plugins',
        routeBasePath: 'plugins',
        sidebarPath: './sidebars-plugins.ts',
      },
    ],
  ],

  // Search runs on the page: no outside service sees what people look for.
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        indexBlog: false,
        docsRouteBasePath: ['/', '/plugins'],
        docsDir: ['guide', 'plugins'],
        highlightSearchTermsOnTargetPage: true,
      },
    ],
  ],

  themeConfig: {
    colorMode: { respectPrefersColorScheme: true },
    navbar: {
      title: 'Relay',
      logo: { alt: '', src: 'img/icon.png' },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'guide',
          position: 'left',
          label: 'Guide',
        },
        {
          type: 'docSidebar',
          sidebarId: 'plugins',
          docsPluginId: 'plugins',
          position: 'left',
          label: 'Plugin guide',
        },
        {
          href: 'https://github.com/nicu/relay-releases/releases',
          label: 'Download',
          position: 'right',
        },
        {
          href: 'https://github.com/nicu/relay-releases/issues',
          label: 'Report an issue',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      copyright: `© ${new Date().getFullYear()} Relay`,
    },
    prism: { theme: prismThemes.github, darkTheme: prismThemes.dracula },
  } satisfies Preset.ThemeConfig,
};

export default config;
