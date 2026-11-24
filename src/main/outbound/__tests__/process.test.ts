// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { runProcess, runProcessSync } from '../process';

const node = { env: { ELECTRON_RUN_AS_NODE: '1' } };
const echo = ['-e', 'process.stdout.write(process.argv[1])'];
const shellish = '$(echo hi); `whoami` > out.txt';

describe('running a program', () => {
  it('passes arguments as they are, never through a shell', async () => {
    expect(
      await runProcess(process.execPath, [...echo, shellish], node),
    ).toEqual({ status: 0, stdout: shellish, stderr: '' });
    expect(
      runProcessSync(process.execPath, [...echo, shellish], node).stdout,
    ).toBe(shellish);
  });

  it('says how it ended when it fails, or is missing', async () => {
    expect(
      (await runProcess(process.execPath, ['-e', 'process.exit(3)'], node))
        .status,
    ).toBe(3);
    expect((await runProcess('no-such-program-relay', [])).status).toBeNull();
  });
});
