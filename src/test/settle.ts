/**
 * Lets what a step started in the background finish: a refresh it fired
 * and forgot, the writes and broadcasts after it. Turns of the event loop,
 * not a fixed wait, so it's as quick as the work and never a guess at how
 * long it takes. Work that waits on a timer of its own isn't covered: wait
 * for what it does with `vi.waitFor`.
 */
export async function settle(turns = 20) {
  for (let i = 0; i < turns; i++)
    await new Promise<void>((resolve) => setImmediate(resolve));
}
