/**
 * One open-source package that ships inside Relay, with its license as the
 * package states it. Collected at build time from package-lock.json
 * (`scripts/vite-licenses.mts`) and read by Settings › Licenses.
 */
export interface ThirdPartyLicense {
  name: string;
  version: string;
  /** The SPDX expression from its package.json (`MIT`, `(AFL-2.1 OR BSD-3-Clause)`). */
  license: string;
  /** Its LICENSE / COPYING / NOTICE files, joined; empty when it ships none. */
  text: string;
}
