import { readFileSync } from 'node:fs';

// Single source of truth: package.json (copied into the container image).
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
