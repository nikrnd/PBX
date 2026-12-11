import { AppError, publicState } from './model.mjs';

export const ROLE_LABELS = Object.freeze({ admin: 'Amministratore', manager: 'Manager' });
export const ROLES = Object.freeze(Object.keys(ROLE_LABELS));

// Every capability the server can check. Unknown names are programming errors.
export const PERMISSIONS = Object.freeze([
  'stats.read',          // panoramica, grafici e registro chiamate
  'extensions.read',     // elenco interni
  'extensions.create',   // crea un nuovo interno
  'extensions.manage',   // modifica, rinumera, disabilita, elimina interni
  'credentials.read',    // password SIP degli interni e PIN segreteria
  'config.apply',        // ricarica la configurazione su Asterisk
  'config.manage',       // rubrica, flusso chiamate, linea SIP, impostazioni
  'calls.control',       // avvia o chiude chiamate dalla console
  'data.export',         // esportazione JSON dei dati
  'audit.read',          // registro attività
  'users.manage',        // gestione utenti e ruoli
  'security.manage',     // cifratura SIP/voce e certificati
]);

// The administrator can do everything. The manager is deliberately limited to
// the permissions below: change this one table to change what managers may do.
const MANAGER = Object.freeze(new Set(['stats.read', 'extensions.read', 'extensions.create', 'credentials.read', 'config.apply']));

export function can(role, permission) {
  if (!PERMISSIONS.includes(permission)) throw new Error(`Permesso sconosciuto: ${permission}`);
  return role === 'admin' || (role === 'manager' && MANAGER.has(permission));
}
export function authorize(user, permission) {
  if (!user || !can(user.role, permission)) throw new AppError('Non hai il permesso di eseguire questa operazione.', 403, 'forbidden');
}
export const permissionsOf = role => PERMISSIONS.filter(p => can(role, p));

// Which permission does a request need? null = any signed-in user, undefined = unknown route.
export function requiredPermission(method, pathname) {
  const m = method === 'HEAD' ? 'GET' : method;
  if (['/api/session', '/api/me', '/api/activity', '/api/logout'].includes(pathname)) return null;
  if (pathname.startsWith('/api/account/')) return null;
  if (m === 'GET' && pathname === '/api/state') return 'stats.read';
  if (m === 'GET' && pathname === '/api/provision') return 'credentials.read';
  if (m === 'GET' && pathname === '/api/backup') return 'data.export';
  if (pathname === '/api/users' || pathname.startsWith('/api/users/')) return 'users.manage';
  if (/^\/api\/(security|intrusion|import)(?:\/|$)/.test(pathname)) return 'security.manage';
  if (m === 'POST' && pathname === '/api/apply') return 'config.apply';
  if (['/api/call', '/api/hangup'].includes(pathname)) return 'calls.control';
  if (/^\/api\/extensions(?:\/|$)/.test(pathname)) return m === 'POST' ? 'extensions.create' : 'extensions.manage';
  if (/^\/api\/(?:contacts|routing|trunk|settings)(?:\/|$)/.test(pathname)) return 'config.manage';
  return undefined;
}

// The manager sees what is needed to create extensions and read statistics,
// but not the address book, the provider line or call-routing details.
export function stateFor(user, state) {
  const full = publicState(state);
  if (can(user.role, 'config.manage')) return full;
  return {
    schemaVersion: full.schemaVersion, revision: full.revision, appliedRevision: full.appliedRevision,
    extensions: full.extensions, contacts: [],
    routing: { members: [], mailbox: '', voicemail: false, schedule: false, days: [], open: '', close: '', timeout: 0, timezone: full.routing.timezone },
    trunk: { enabled: full.trunk.enabled, host: '', username: '', number: '', international: false, hasPassword: false },
    settings: { company: full.settings.company, retentionDays: full.settings.retentionDays, pbxHost: full.settings.pbxHost },
  };
}
