import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const INSECURE_SECRETS = new Set([
  'agrinova_dev_secret_2026',
  'secret',
  'changeme',
  'default',
  'replace_with_a_strong_random_secret_at_least_32_characters_long'
]);

export function loadConfig(env = process.env) {
  const jwtSecret = (env.JWT_SECRET || '').trim();
  if (!jwtSecret || jwtSecret.length < 32 || INSECURE_SECRETS.has(jwtSecret)) {
    throw new Error(
      'FATAL CONFIG ERROR: JWT_SECRET environment variable is required, must be at least 32 characters long, and must not use an insecure placeholder/default value.'
    );
  }

  const rawMode = (env.APP_MODE || 'production').trim().toLowerCase();
  const appMode = rawMode === 'demo' ? 'demo' : 'production';
  const port = parseInt(env.PORT || '5000', 10) || 5000;
  const tokenTtlSeconds = Math.max(300, parseInt(env.JWT_EXPIRES_IN_SECONDS || '43200', 10) || 43200);
  const demoUserPassword = env.DEMO_USER_PASSWORD || 'AgriNova#2026';
  const corsOrigin = (env.CORS_ORIGIN || '*').trim();
  const authRateLimitMax = Math.max(1, parseInt(env.AUTH_RATE_LIMIT_MAX || '40', 10) || 40);
  const authRateLimitWindowMs = Math.max(1000, parseInt(env.AUTH_RATE_LIMIT_WINDOW_MS || '900000', 10) || 900000);

  return {
    port,
    appMode,
    isDemoMode: appMode === 'demo',
    jwtSecret,
    tokenTtlSeconds,
    demoUserPassword,
    corsOrigin,
    authRateLimitMax,
    authRateLimitWindowMs
  };
}
