/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />
declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}
declare module '*.css';
declare module '*.svg' {
  const url: string;
  export default url;
}
declare module '*?inline' {
  /** The file as a data URL, built into the bundle. */
  const dataUrl: string;
  export default dataUrl;
}
declare module '*?raw' {
  const content: string;
  export default content;
}
