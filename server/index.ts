import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createMindoraApp } from './app.ts';
import { getSharedDatabase } from './db.ts';

// Load local secrets cleanly if present
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const database = getSharedDatabase();
const app = createMindoraApp(database);

const serveStatic =
  process.argv.includes('--serve') || process.env.NODE_ENV === 'production';
const distDir = path.resolve(process.cwd(), 'dist');

if (serveStatic && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Periodically purge expired sessions & passkey challenges
const cleanupTimer = setInterval(() => {
  try {
    const nowIso = new Date().toISOString();
    database.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);
    database.db.prepare('DELETE FROM passkey_challenges WHERE expires_at <= ?').run(nowIso);
  } catch {
    // Ignore transient cleanup error
  }
}, 15 * 60 * 1000);
cleanupTimer.unref?.();

const PORT = Number(process.env.PORT || (serveStatic ? 3000 : 3001));
const HOST = process.env.HOST || '0.0.0.0';

const server = app.listen(PORT, HOST, () => {
  console.log(
    `[Mindora Backend] Listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (${
      serveStatic ? 'full-stack production' : 'API server'
    })`
  );
});

const shutdown = () => {
  clearInterval(cleanupTimer);
  server.close(() => {
    database.close();
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
