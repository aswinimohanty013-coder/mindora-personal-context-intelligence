import type { IncomingMessage, ServerResponse } from 'node:http';
import { createMindoraApp, normalizeVercelApiUrl } from '../backend/app.ts';
import { getSharedDatabase } from '../backend/db.ts';

let cachedApp: ReturnType<typeof createMindoraApp> | null = null;
let initError: unknown = null;

function getApp() {
  if (!cachedApp && !initError) {
    try {
      cachedApp = createMindoraApp(getSharedDatabase());
    } catch (err) {
      initError = err;
      console.error('[Mindora Vercel Init Error]', err);
    }
  }
  return cachedApp;
}

export default function handler(
  req: IncomingMessage & { url?: string },
  res: ServerResponse
) {
  req.url = normalizeVercelApiUrl(req.url);
  const app = getApp();
  if (!app) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: 'Mindora API failed to initialize. Check Vercel function logs.',
      })
    );
    return;
  }
  return app(req as never, res as never);
}
