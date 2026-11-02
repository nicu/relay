// The real app's Assistant against a fake model of its own (server.ts),
// started for each test and set as the app's model before the test begins:
// Settings › Model on OpenAI-compatible, its Endpoint the fake's (a local
// address, which asks first: the dialog is approved as the user would).
// The fake also passes the fake Jira's requests on, and the app is given its
// origin as Jira's: demo mode's main reaches only that one origin, so Test
// and the warm-up reach the model too. Scripts queue answers with
// `model.answer(...)`; anything asked that no answer was scripted for fails
// the test, as the fake Jira's unknown routes do.
//
//   const test = online.extend(fakeModel);   // online: e2e/fake-jira's test
//   test('…', async ({ page, model }) => {
//     model.answer({ calls: [{ name: 'search', input: { … } }] }, 'Words.');

import {
  expect,
  type ElectronApplication,
  type Fixtures,
  type Page,
} from '@playwright/test';
import type { FakeJira } from '../fake-jira';
import { approveNextDialog } from '../helpers';
import { FakeModel, MODEL } from './server';

export {
  FakeModel,
  MODEL,
  type Answer,
  type ModelRequest,
  type ScriptedCall,
} from './server';

/** Points the app's Assistant at `model`, as Settings › Model would. */
export async function useModel(
  page: Page,
  app: ElectronApplication,
  model: FakeModel,
) {
  await approveNextDialog(app);
  await page.evaluate(
    (value) =>
      (
        window as unknown as {
          relay: {
            commands: { run(id: string, params: unknown): Promise<unknown> };
          };
        }
      ).relay.commands.run('settings.set', { key: 'assistant', value }),
    { provider: 'openai-compatible', baseUrl: model.baseUrl, model: MODEL },
  );
}

export const fakeModel: Fixtures<
  {
    model: FakeModel;
    /** A port to try first (0: any), so the Endpoint shown stays the same. */
    modelPort: number;
    modelSetUp: void;
  },
  object,
  {
    app: ElectronApplication;
    page: Page;
    jira: FakeJira;
    env: Record<string, string>;
  }
> = {
  modelPort: [0, { option: true }],
  model: async ({ jira, modelPort }, use) => {
    const model = await new FakeModel(jira.origin).start(modelPort);
    await use(model);
    await model.stop();
    expect(model.problems, 'what the fake model was asked unscripted').toEqual(
      [],
    );
  },
  // Jira through the fake model's origin, the one main may reach.
  env: async ({ env, model }, use) =>
    use({ ...env, RELAY_DEMO_JIRA: model.origin }),
  modelSetUp: [
    async ({ app, page, model }, use) => {
      await useModel(page, app, model);
      await use();
    },
    { auto: true },
  ],
};
