import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELOAD_MODULES, ACL_MODULE } from '../server/config.mjs';

// The configuration reload keeps the module list it always had. The ACL module is reloaded
// first, on a best-effort basis, so its absence cannot block an apply or a restore.
test('apply keeps the strict module list and reloads the ACL best effort', () => {
  assert.deepEqual([...RELOAD_MODULES], ['res_pjsip.so', 'res_pjsip_outbound_registration.so', 'pbx_config.so', 'app_voicemail.so']);
  assert.equal(ACL_MODULE, 'res_pjsip_acl.so');
});
