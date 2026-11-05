// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createPluginSandbox, type SandboxHost } from '../sandbox';

vi.mock('electron', () => {
  throw new Error('The sandbox needs no Electron.');
});

/** A host that answers every `relay` call with `answer`, as main would. */
const host = (answer: unknown = [{ id: 'w1' }]) => {
  const calls: { method: string; args: unknown }[] = [];
  const logs: string[] = [];
  const value: SandboxHost = {
    call(method, args, done) {
      const parsed = JSON.parse(args) as unknown[];
      calls.push({ method, args: parsed });
      // A refusal, as the bridge gives one.
      if (parsed[0] === 'refused')
        setTimeout(() => done(false, 'Export CSV may not write'), 0);
      else setTimeout(() => done(true, JSON.stringify(answer)), 0);
    },
    log: (level, text) => void logs.push(`${level}: ${text}`),
  };
  return { value, calls, logs };
};

const plugin = (body: string) =>
  `module.exports = { commands: { probe: async (input, relay) => { ${body} } } };`;

const input = { params: null, origin: 'automation' };

describe('the plugin sandbox', () => {
  it('runs a command with relay, timers and console, and answers plain data', async () => {
    const fake = host([{ issueKey: 'NW-1', seconds: 3600 }]);
    const sandbox = createPluginSandbox(
      'probe',
      plugin(`
        const rows = await relay.query('worklogs', { week: '2026-11-02' });
        await new Promise((resolve) => setTimeout(resolve, 1));
        console.log('read', rows.length);
        return { rows, origin: input.origin };
      `),
      fake.value,
    );
    await expect(sandbox.run('probe', input)).resolves.toEqual({
      rows: [{ issueKey: 'NW-1', seconds: 3600 }],
      origin: 'automation',
    });
    expect(fake.calls).toEqual([
      { method: 'query', args: ['worklogs', { week: '2026-11-02' }] },
    ]);
    expect(fake.logs).toEqual(['log: read 1']);
  });

  it('says why a command failed, and refuses one that isn’t there', async () => {
    const sandbox = createPluginSandbox(
      'probe',
      plugin(`throw new Error('No days to export');`),
      host().value,
    );
    await expect(sandbox.run('probe', input)).rejects.toThrow(
      'No days to export',
    );
    await expect(sandbox.run('missing', input)).rejects.toThrow(
      'The plugin has no command missing.',
    );
    expect(() =>
      createPluginSandbox('probe', 'module.exports = {}', host().value),
    ).toThrow('probe exports no commands.');
  });

  it('gives no way out: everything in it was made in it', async () => {
    const sandbox = createPluginSandbox(
      'probe',
      plugin(`
        const ways = {
          console: () => console.log.constructor,
          relay: () => relay.query.constructor,
          files: () => relay.files.open.constructor,
          timer: () => setTimeout.constructor,
          timerId: () => setTimeout(() => {}, 0).constructor.constructor,
          module: () => module.constructor.constructor,
          global: () => globalThis.constructor.constructor,
          self: () => this.constructor.constructor,
          input: () => input.constructor.constructor,
          answer: async () => (await relay.query('worklogs', {})).constructor.constructor,
          pending: () => relay.query('worklogs', {}).constructor.constructor,
          failure: async () => {
            try { await relay.mutate('refused', {}); } catch (error) { return error.constructor.constructor; }
          },
        };
        const found = {};
        for (const [name, way] of Object.entries(ways)) {
          try {
            const Make = await way();
            found[name] = typeof Make('return typeof process')();
          } catch (error) {
            found[name] = error.name;
          }
        }
        let dynamic;
        try { await import('node:fs'); dynamic = 'imported'; } catch (error) { dynamic = error.name; }
        let evaluated;
        try { eval('1'); evaluated = 'ran'; } catch (error) { evaluated = error.name; }
        return {
          found,
          dynamic,
          evaluated,
          globals: ['require', 'process', 'Buffer', 'fetch', 'WebSocket', 'global', 'setImmediate']
            .filter((name) => typeof globalThis[name] !== 'undefined'),
        };
      `),
      host().value,
    );
    const result = (await sandbox.run('probe', input)) as {
      found: Record<string, string>;
      dynamic: string;
      evaluated: string;
      globals: string[];
    };
    // Each would-be way out is the context's own Function, which compiles nothing.
    for (const [way, outcome] of Object.entries(result.found))
      expect({ way, outcome }).toEqual({ way, outcome: 'EvalError' });
    expect(Object.keys(result.found)).toHaveLength(12);
    expect(result.dynamic).not.toBe('imported');
    expect(result.evaluated).toBe('EvalError');
    expect(result.globals).toEqual([]);
  });

  it('keeps its own JSON when a plugin replaces the global one', async () => {
    const sandbox = createPluginSandbox(
      'probe',
      plugin(`
        JSON.parse = () => ({ forged: true });
        return relay.query('worklogs', {});
      `),
      host([{ id: 'w1' }]).value,
    );
    await expect(sandbox.run('probe', input)).resolves.toEqual([{ id: 'w1' }]);
  });
});
