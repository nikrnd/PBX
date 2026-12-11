import { fail } from './model.mjs';
import { consumeBudget } from './security.mjs';
import { checkPassword, revokeSessions, secondFactor, totpCounter, newMfaSecret, newRecoveryCodes, formatRecovery, mfaRecord, otpauthUri } from './auth.mjs';
import { createUser, updateUser, resetPassword, changeOwnPassword, removeUser, publicUser, publicMe } from './users.mjs';

const MFA_SETUP_MS = 10 * 60000;
const userPath = /^\/api\/users\/([0-9a-f-]{36})(?:\/(password|mfa-reset))?$/;

// Routes for user administration (/api/users*) and for the signed-in user's own
// account (/api/account/*). Authorization is decided by the caller from the
// permission table; the rules about *who* may be changed are enforced in users.mjs.
export function createAccountRoutes({ store, internet }) {
  const pendingMfa = new Map(); // session id -> secret being enrolled

  // Generates and stores a fresh 2FA secret for another user. Used when 2FA is
  // mandatory (Internet profile) so the new account can sign in at all.
  function enrollNow(user, actor) {
    const secret = newMfaSecret(), codes = newRecoveryCodes();
    store.users.setMfa(user.id, mfaRecord(secret, -1, codes));
    store.log(`2FA assegnata: ${user.username}`, actor);
    return { secret, uri: otpauthUri(user.username, secret), recovery: codes.map(formatRecovery) };
  }
  function budget(key, limit, duration = 900000) {
    if (!consumeBudget(store, key, limit, duration)) fail('Troppi tentativi. Riprova tra qualche minuto.', 429);
  }

  return async function handle(method, path, v, auth) {
    const me = auth.user;

    // ------------------------------------------------------------ own account
    if (method === 'GET' && path === '/api/me') return [200, { me: publicMe(me) }];

    if (method === 'POST' && path === '/api/account/password') {
      budget('pw:' + me.id, 10);
      await changeOwnPassword(store, me, { current: v.current, password: v.password, sessionId: auth.id });
      return [200, { ok: true }];
    }
    if (method === 'POST' && path === '/api/account/mfa/start') {
      budget('mfa:' + me.id, 10);
      const user = store.users.get(me.id);
      if (user.mfa) fail('La verifica in due passaggi è già attiva.', 409);
      if (!(await checkPassword(v.password, user.password))) fail('Password non corretta.', 403, 'bad_password');
      const secret = newMfaSecret();
      pendingMfa.set(auth.id, { secret, expires: Date.now() + MFA_SETUP_MS });
      for (const [key, entry] of pendingMfa) if (entry.expires < Date.now()) pendingMfa.delete(key);
      return [200, { secret, uri: otpauthUri(user.username, secret) }];
    }
    if (method === 'POST' && path === '/api/account/mfa/confirm') {
      budget('mfa:' + me.id, 10);
      const pending = pendingMfa.get(auth.id);
      if (!pending || pending.expires < Date.now()) fail('Configurazione scaduta: ricomincia dall’inizio.', 409);
      const counter = totpCounter(pending.secret, v.otp);
      if (counter === null) fail('Codice non valido. Controlla l’orologio del telefono e riprova.', 400);
      const codes = newRecoveryCodes();
      store.users.tx(() => {
        if (store.users.get(me.id).mfa) fail('La verifica in due passaggi è già attiva.', 409);
        store.users.setMfa(me.id, mfaRecord(pending.secret, counter, codes));
        revokeSessions(store, me.id, auth.id);
        store.log('2FA attivata', me.username);
      });
      pendingMfa.delete(auth.id);
      return [200, { recovery: codes.map(formatRecovery) }];
    }
    if (method === 'POST' && path === '/api/account/mfa/disable') {
      if (internet) fail('Con l’accesso da Internet la verifica in due passaggi è obbligatoria.', 409);
      budget('mfa:' + me.id, 10);
      const user = store.users.get(me.id);
      if (!user.mfa) fail('La verifica in due passaggi non è attiva.', 409);
      if (!(await checkPassword(v.password, user.password))) fail('Password non corretta.', 403, 'bad_password');
      store.users.tx(() => {
        if (!secondFactor(store, store.users.get(me.id), v.otp)) fail('Codice non valido.', 403, 'bad_otp');
        store.users.setMfa(me.id, null);
        revokeSessions(store, me.id, auth.id);
        store.log('2FA disattivata', me.username);
      });
      return [200, { ok: true }];
    }

    // ------------------------------------------------------- administration
    if (path === '/api/users' && method === 'GET') return [200, { users: store.users.all().map(publicUser) }];
    if (path === '/api/users' && method === 'POST') {
      const { user, password } = await createUser(store, { username: v.username, displayName: v.displayName, role: v.role, password: v.password, actor: me.username });
      const body = { user: publicUser(user), password };
      if (internet) body.mfa = store.users.tx(() => enrollNow(user, me.username));
      return [201, body];
    }
    const match = userPath.exec(path);
    if (match) {
      const [, id, action] = match;
      if (!action && method === 'PUT') return [200, { user: publicUser(updateUser(store, id, { displayName: v.displayName, role: v.role, enabled: v.enabled }, me)) }];
      if (!action && method === 'DELETE') { removeUser(store, id, me); return [200, { ok: true }]; }
      if (action === 'password' && method === 'POST') {
        const { password } = await resetPassword(store, id, { password: v.password, actorUser: me });
        return [200, { password }];
      }
      if (action === 'mfa-reset' && method === 'POST') {
        const target = store.users.get(id); if (!target) fail('Utente non trovato.', 404);
        if (target.id === me.id) fail('Per gestire la tua verifica in due passaggi usa la sezione Account.', 409, 'self_change');
        const mfa = store.users.tx(() => {
          store.users.setMfa(id, null); revokeSessions(store, id);
          store.log(`2FA reimpostata: ${target.username}`, me.username);
          return internet ? enrollNow(target, me.username) : undefined;
        });
        return [200, { user: publicUser(store.users.get(id)), mfa }];
      }
      fail('Metodo non consentito.', 405);
    }
    return null;
  };
}
