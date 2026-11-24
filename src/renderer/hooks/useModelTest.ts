import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModelTest } from '../view-models/settingsPage';
import { runCommand } from './useCommands';
import { errorMessage } from '../../shared/errors';

/**
 * Test connection, shared by the Model page's rows (its models, the key);
 * a result for another endpoint than the current one is stale. While
 * `shown` (the Model page, the assistant on) it tests once by itself.
 */
export function useModelTest(baseUrl: string, shown: boolean) {
  const [test, setTest] = useState<ModelTest & { url?: string }>({
    testing: false,
  });
  const testRun = useRef(0);
  const testModel = useCallback(() => {
    const run = ++testRun.current;
    setTest((last) => ({ ...last, testing: true }));
    void runCommand('assistant.testConnection', undefined).then(
      (result) => {
        if (run === testRun.current) {
          setTest({ testing: false, result, url: baseUrl });
        }
      },
      (error: unknown) => {
        if (run === testRun.current) {
          setTest({
            testing: false,
            error: errorMessage(error),
            url: baseUrl,
          });
        }
      },
    );
  }, [baseUrl]);
  const modelTest: ModelTest =
    test.testing || test.url === baseUrl ? test : { testing: false };

  const tested = useRef(false);
  useEffect(() => {
    if (!shown || tested.current) return;
    tested.current = true;
    testModel();
  }, [shown, testModel]);

  return { modelTest, testModel };
}
