import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createMindoraApp } from './app.ts';
import { getSharedDatabase, resolveProjectRoot } from './db.ts';

const PROJECT_ROOT = resolveProjectRoot();

// Load local secrets cleanly if present
dotenv.config({ path: path.resolve(PROJECT_ROOT, '.env.local') });
dotenv.config({ path: path.resolve(PROJECT_ROOT, '.env') });

const database = getSharedDatabase();
const app = createMindoraApp(database);

const serveStatic =
  process.argv.includes('--serve') || process.env.NODE_ENV === 'production';
const distDir = path.resolve(PROJECT_ROOT, 'dist');

if (serveStatic && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else if (serveStatic) {
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res
      .status(503)
      .send('Mindora frontend build (dist/) not found. Run "npm run build" before starting.');
  });
}

// Periodically purge expired sessions & passkey challenges
const cleanupTimer = setInterval(() => {
  void database.purgeExpiredAuthTokens().catch(() => {
    // Ignore transient cleanup error
  });
}, 15 * 60 * 1000);
cleanupTimer.unref?.();

const PORT = Number(process.env.PORT || (serveStatic ? 3000 : 3001));
const HOST = process.env.HOST || '0.0.0.0';

async function startServer() {
  await database.ready();

  const server = app.listen(PORT, HOST, () => {
    console.log(
      `[Mindora Backend] Listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (${
        serveStatic ? 'full-stack production' : 'API server'
      }, db=${database.driver})`
    );
  });

  const shutdown = () => {
    clearInterval(cleanupTimer);
    server.close(() => {
      void database.close().finally(() => {
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[Mindora Backend] Failed to initialize database or start server:', err);
  process.exit(1);
});
