import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';

// Interactive prompts for the command-line tools. Secrets are never echoed and
// are never accepted as command-line arguments (they would reach shell history).
export function prompter() {
  if (!process.stdin.isTTY) throw new Error('Serve un terminale interattivo. Nessuna password viene accettata negli argomenti.');
  let mute = false;
  const output = new Writable({ write(chunk, _encoding, done) { if (!mute) process.stdout.write(chunk); done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return {
    ask: question => rl.question(question),
    async secret(question) {
      process.stdout.write(question); mute = true;
      try { return await rl.question(''); } finally { mute = false; console.log(); }
    },
    close: () => rl.close(),
  };
}
