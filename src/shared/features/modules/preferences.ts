// Which feature modules are on (docs/modules.md): one choice for the whole
// app, whichever Jira account is open, as it's about how much of Relay the
// user wants to see.

import { MODULES_ALL, readModules, type ModulesOn } from '../../modules';
import { preference } from '../../preferences';

export const MODULES_PREFERENCES = {
  /**
   * Every one on, as before modules; a fresh install starts with the core
   * instead (`MODULES_NEW`), which main stores once as it first opens
   * (`features/settings.ts`).
   */
  modules: preference<ModulesOn>({
    default: MODULES_ALL,
    scope: 'app',
    read: (value, { fallback }) => readModules(value, fallback),
  }),
};
