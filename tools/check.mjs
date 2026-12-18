import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
for (const dir of ['server', 'tests', 'tools', 'docker', 'dist']) {
  for (const file of readdirSync(dir).filter(x => /\.(mjs|js)$/.test(x))) {
    const result = spawnSync(process.execPath, ['--check', `${dir}/${file}`], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status || 1);
  }
}
for (const dir of ['docker', 'tools']) {
  for (const file of readdirSync(dir).filter(x => x.endsWith('.sh'))) {
    // Each script is checked by the shell named in its first line.
    const shell = readFileSync(`${dir}/${file}`, 'utf8').startsWith('#!/bin/bash') ? 'bash' : 'sh';
    const result = spawnSync(shell, ['-n', `${dir}/${file}`], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status || 1);
  }
}
console.log('Sintassi JavaScript e shell verificata.');
