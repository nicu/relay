// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { data, NOW, toolHarness } from './harness';

const running = (issueKey: string) => ({
  id: `timer-${issueKey}`,
  issueKey,
  day: '2026-10-14',
  startedAt: NOW - 60_000,
  seconds: 0,
  runningSince: NOW - 60_000,
  source: 'agent',
});

describe('the timer tools run the app’s timer commands', () => {
  it('starts with the agent’s source, from MCP', async () => {
    const { call, ran } = toolHarness({
      commands: { 'timer.start': { id: 'timer-1', started: true } },
    });
    const answer = data(await call('start_timer', { issueKey: 'nw-1' }));
    expect(answer).toMatchObject({ status: 'running' });
    expect(ran).toEqual([
      {
        id: 'timer.start',
        params: { key: 'NW-1', source: 'agent', from: 'mcp' },
      },
    ]);
  });

  it('switches when asked to stop the others', async () => {
    const { call, ran } = toolHarness({
      commands: { 'timer.switch': { id: 'timer-1' } },
    });
    await call('start_timer', { issueKey: 'NW-1', switch: true });
    expect(ran.map((one) => one.id)).toEqual(['timer.switch']);
  });

  it('says a timer already running is kept', async () => {
    const { call } = toolHarness({
      timers: [running('NW-1')],
      commands: { 'timer.start': { id: 'timer-NW-1', started: false } },
    });
    const answer = data(await call('start_timer', { issueKey: 'NW-1' }));
    expect(answer).toMatchObject({
      status: 'already running',
      timer: { issueKey: 'NW-1' },
    });
  });

  it('stops one issue’s timer, or all of them', async () => {
    const one = toolHarness({ timers: [running('NW-1'), running('NW-2')] });
    await one.call('stop_timer', { issueKey: 'NW-1' });
    expect(one.ran).toEqual([{ id: 'timer.stop', params: { key: 'NW-1' } }]);

    const all = toolHarness({ timers: [running('NW-1'), running('NW-2')] });
    const answer = data(await all.call('stop_timer', { all: true }));
    expect(all.ran).toEqual([{ id: 'timer.stopAll', params: undefined }]);
    expect(answer).toMatchObject({ status: 'stopped' });
  });

  it('runs nothing when nothing runs', async () => {
    const { call, ran } = toolHarness();
    const answer = data(await call('stop_timer', { issueKey: 'NW-1' }));
    expect(answer).toEqual({ status: 'nothing running', issueKey: 'NW-1' });
    expect(ran).toEqual([]);
  });
});
