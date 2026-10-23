// Drives the demo's main window from inside main: commands by id (as every
// trigger does), keys and clicks as input events, screenshots with
// capturePage and videos as captured frames joined by ffmpeg. No debugging
// port, no extra dependency.

import { app, type BrowserWindow } from 'electron';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CommandId, CommandParams } from '../../shared/commands';
import type { AppContext } from '../core/context';
import { DEMO_DIR } from '.';
import { timesheetTour } from './tours/timesheet';

export const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface Driver {
  win: BrowserWindow;
  run<K extends CommandId>(id: K, params?: CommandParams<K>): Promise<unknown>;
  /** A key with modifiers, as an accelerator: `Shift+A`, `Right`, `Enter`. */
  key(accelerator: string): Promise<void>;
  /** Clicks the first element matching a CSS selector, at its centre. */
  click(selector: string): Promise<void>;
  /** Focuses the first element matching a CSS selector. */
  focus(selector: string): Promise<void>;
  shot(name: string): Promise<void>;
  /** Records `steps` to `<name>.mp4`. */
  video(name: string, steps: () => Promise<void>): Promise<void>;
  wait: typeof wait;
}

const TOURS: Record<string, (driver: Driver) => Promise<void>> = {
  timesheet: timesheetTour,
};

/** Runs RELAY_DEMO_SCRIPT on the main window, then quits. */
export async function runDemoScript(context: AppContext) {
  const name = process.env.RELAY_DEMO_SCRIPT;
  if (!name || !DEMO_DIR) return;
  const tour = TOURS[name];
  if (!tour) {
    console.error(`[demo] no tour named ${name}: ${Object.keys(TOURS)}`);
    return;
  }
  const out = path.resolve(
    process.env.RELAY_DEMO_OUT ?? path.join(DEMO_DIR, 'captures'),
  );
  mkdirSync(out, { recursive: true });

  const win = context.windows.open('main');
  win.setContentSize(1440, 900);
  win.center();
  if (win.webContents.isLoading()) {
    await new Promise((resolve) =>
      win.webContents.once('did-finish-load', () => resolve(undefined)),
    );
  }
  await wait(1500);

  const sendKey = (keyCode: string, modifiers: string[]) => {
    const mods = modifiers as Electron.InputEvent['modifiers'];
    win.webContents.sendInputEvent({
      type: 'keyDown',
      keyCode,
      modifiers: mods,
    });
    if (keyCode.length === 1)
      win.webContents.sendInputEvent({
        type: 'char',
        keyCode,
        modifiers: mods,
      });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers: mods });
  };

  const driver: Driver = {
    win,
    run: (id, params) => context.commands.run(id, params as never, win),
    async key(accelerator) {
      const parts = accelerator.split('+');
      const keyCode = parts.pop() ?? '';
      sendKey(
        keyCode,
        parts.map((part) => part.toLowerCase().replace('cmd', 'meta')),
      );
      await wait(250);
    },
    async click(selector) {
      const rect = (await win.webContents.executeJavaScript(
        `(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
          return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`,
      )) as { x: number; y: number } | null;
      if (!rect) {
        console.warn(`[demo] nothing matches ${selector}`);
        return;
      }
      const x = Math.round(rect.x);
      const y = Math.round(rect.y);
      win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
      win.webContents.sendInputEvent({
        type: 'mouseDown',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
      win.webContents.sendInputEvent({
        type: 'mouseUp',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
      await wait(300);
    },
    async focus(selector) {
      await win.webContents.executeJavaScript(
        `document.querySelector(${JSON.stringify(selector)})?.focus()`,
      );
      await wait(150);
    },
    async shot(name) {
      await wait(400);
      const image = await win.webContents.capturePage();
      writeFileSync(path.join(out, `${name}.png`), image.toPNG());
      console.log(`[demo] ${name}.png`);
    },
    async video(name, steps) {
      const frames = path.join(out, `.frames-${name}`);
      rmSync(frames, { recursive: true, force: true });
      mkdirSync(frames, { recursive: true });
      let recording = true;
      let index = 0;
      const started = Date.now();
      // 12 frames a second, by the clock: a slow capture repeats the frame.
      const loop = (async () => {
        while (recording) {
          const image = await win.webContents.capturePage();
          const due = Math.floor(((Date.now() - started) / 1000) * 12);
          const png = image.toPNG();
          while (index <= due) {
            writeFileSync(
              path.join(frames, `${String(index).padStart(5, '0')}.png`),
              png,
            );
            index++;
          }
          await wait(40);
        }
      })();
      await steps();
      await wait(800);
      recording = false;
      await loop;
      const result = spawnSync(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-framerate',
          '12',
          '-i',
          path.join(frames, '%05d.png'),
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          path.join(out, `${name}.mp4`),
        ],
        { stdio: 'inherit' },
      );
      if (result.status === 0) rmSync(frames, { recursive: true, force: true });
      console.log(`[demo] ${name}.mp4 (${index} frames)`);
    },
    wait,
  };

  try {
    await tour(driver);
  } catch (error) {
    console.error('[demo] the tour failed', error);
  }
  console.log(`[demo] captures in ${out}`);
  app.quit();
}
