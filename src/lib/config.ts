/**
 * Firebase Web SDK configuration, injected at build time from `VITE_FIREBASE_*`
 * environment variables. Never hardcoded in source.
 */

const REQUIRED_FIREBASE_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

function readEnv(value: string | undefined): string {
  return (value ?? '').trim();
}

const apiKey = readEnv(import.meta.env.VITE_FIREBASE_API_KEY);
const authDomain = readEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
const projectId = readEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const storageBucket = readEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
const messagingSenderId = readEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const appId = readEnv(import.meta.env.VITE_FIREBASE_APP_ID);
const measurementId = readEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID);

export const REQUIRED_FIREBASE_ENV_VARS: readonly string[] = REQUIRED_FIREBASE_ENV_KEYS;

const envEntries: Record<(typeof REQUIRED_FIREBASE_ENV_KEYS)[number], string> = {
  VITE_FIREBASE_API_KEY: apiKey,
  VITE_FIREBASE_AUTH_DOMAIN: authDomain,
  VITE_FIREBASE_PROJECT_ID: projectId,
  VITE_FIREBASE_STORAGE_BUCKET: storageBucket,
  VITE_FIREBASE_MESSAGING_SENDER_ID: messagingSenderId,
  VITE_FIREBASE_APP_ID: appId,
};

/** Names of required Firebase env vars that are empty or missing at build time. */
export const missingFirebaseEnvVars: readonly string[] = REQUIRED_FIREBASE_ENV_KEYS.filter(
  (key) => envEntries[key].length === 0,
);

/** True when all required `VITE_FIREBASE_*` values are provided. */
export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

export const firebaseConfig = {
  apiKey,
  authDomain,
  projectId,
  storageBucket,
  messagingSenderId,
  appId,
  ...(measurementId.length > 0 ? { measurementId } : {}),
};
