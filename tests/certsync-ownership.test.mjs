import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyCertificates, readImport } from '../server/cert-source.mjs';

// Regression: certsync runs as root and must hand the import directory to the service user,
// otherwise the web service cannot read the status and reports certsync as not running.
test('certsync hands the import directory to the service user and the web service reads its status', () => {
  const root = mkdtempSync(join(tmpdir(), 'centralino-certsync-'));
  const source = join(root, 'source'), data = join(root, 'data');
  mkdirSync(source); mkdirSync(data);
  const owner = { uid: process.getuid(), gid: process.getgid() };
  const status = copyCertificates(source, join(data, 'import'), { owner });
  assert.equal(status.ok, false, 'the empty source is refused, but the status is still written');
  assert.equal(statSync(join(data, 'import')).uid, owner.uid);
  const imported = readImport({ dir: data });
  assert.equal(imported.running, true, 'the web service sees that certsync ran');
  assert.ok(imported.error, 'the refusal is reported to the console');
});
