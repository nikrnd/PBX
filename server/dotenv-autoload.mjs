// Import this module first in every entry point: `import './dotenv-autoload.mjs'`.
import { loadDotEnv, projectEnvFile } from './dotenv.mjs';

if (process.env.CENTRALINO_NO_DOTENV !== '1') {
  try { loadDotEnv(projectEnvFile()); }
  catch (error) { console.error(error.message); process.exit(1); }
}
