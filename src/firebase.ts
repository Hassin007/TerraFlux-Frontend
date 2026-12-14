import { initializeApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

let auth: Auth | undefined;

export function firebaseAuth(): Auth {
  if (auth) return auth;

  const env = import.meta.env;
  const required = {
    VITE_FIREBASE_API_KEY: env.VITE_FIREBASE_API_KEY,
    VITE_FIREBASE_AUTH_DOMAIN: env.VITE_FIREBASE_AUTH_DOMAIN,
    VITE_FIREBASE_PROJECT_ID: env.VITE_FIREBASE_PROJECT_ID,
    VITE_FIREBASE_APP_ID: env.VITE_FIREBASE_APP_ID,
  };
  const missing = Object.entries(required).filter(([, value]) => !value?.trim());
  if (missing.length) {
    throw new Error(`Sign-in configuration is missing: ${missing.map(([name]) => name).join(', ')}`);
  }

  auth = getAuth(initializeApp({
    apiKey: required.VITE_FIREBASE_API_KEY,
    authDomain: required.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: required.VITE_FIREBASE_PROJECT_ID,
    appId: required.VITE_FIREBASE_APP_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || undefined,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
    measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || undefined,
  }));
  return auth;
}
