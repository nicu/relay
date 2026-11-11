// A file's text as the code index read it: its blob at the indexed HEAD,
// so a symbol's lines are the ones the index has (the working tree may
// have moved on).

import { isBinary } from '../knowledge/sources/git-files';
import { readBlobs } from '../knowledge/sources/git-stream';

/** The blob's text from the repository at `folder`; null when git lacks it or it's binary. */
export async function readBlobText(
  folder: string,
  blob: string,
): Promise<string | null> {
  try {
    const bytes = (await readBlobs(folder, [blob])).get(blob);
    return bytes && !isBinary(bytes) ? bytes.toString('utf8') : null;
  } catch {
    return null;
  }
}
