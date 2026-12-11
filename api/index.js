import { createApp } from '../server/app.js';

let cachedApp = null;

export function getVercelApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

export function resetVercelApp() {
  if (cachedApp?.locals?.db) {
    try {
      cachedApp.locals.db.close();
    } catch {
      // ignore close errors during test/reset
    }
  }
  cachedApp = null;
}

export default function handler(req, res) {
  return getVercelApp()(req, res);
}
