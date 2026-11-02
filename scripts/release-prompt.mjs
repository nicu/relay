// Asks for a passphrase on the terminal without echoing it, for
// release-keygen.mjs and release-publish.mjs (docs/updates.md › Signing).

/** The line typed after `question`, not shown as it is typed. */
export function askHidden(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    return Promise.reject(
      new Error(
        'No terminal to ask the passphrase on: run this in a terminal.',
      ),
    );
  }
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  let answer = '';
  return new Promise((resolve, reject) => {
    const done = (error) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error);
      else resolve(answer);
    };
    const onData = (text) => {
      for (const char of text) {
        if (char === '\r' || char === '\n') return done();
        // Ctrl-C, Ctrl-D
        if (char === '\u0003' || char === '\u0004')
          return done(new Error('Cancelled.'));
        if (char === '\u007f' || char === '\b') answer = answer.slice(0, -1);
        else answer += char;
      }
    };
    stdin.on('data', onData);
  });
}
