import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(__dirname, '..', '.env');
if (existsSync(envPath)) {
  for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const separator = line.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

const databaseConfigured = Boolean(
  process.env.MONGODB_URI && process.env.JWT_SIGNING_KEY,
);

process.env.E2E_DATABASE = databaseConfigured ? '1' : '0';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017';
process.env.JWT_SIGNING_KEY ??=
  'e2e-placeholder-signing-key-at-least-32-characters';
process.env.BOOKING_ENCRYPTION_KEY ??= 'ci-e2e-booking-encryption-test-key';
