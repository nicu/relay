/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />
/** Build-time settings, from vite.main.config.mts (main only; empty by default). */
declare const __RELAY_GOOGLE_CLIENT_ID__: string | undefined;
declare const __RELAY_GOOGLE_CLIENT_SECRET__: string | undefined;
declare const __RELAY_GOOGLE_DOMAIN__: string | undefined;
declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}
declare module '*.css';
declare module '*.svg' {
  const url: string;
  export default url;
}
declare module '*?raw' {
  const content: string;
  export default content;
}
