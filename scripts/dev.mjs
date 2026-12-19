import { spawn } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

const backend = spawn(process.execPath, [tsxCli, 'watch', 'backend/index.ts'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.API_PORT || '3001' },
});

const frontend = spawn(
  process.execPath,
  [viteBin, '--port=3000', '--host=0.0.0.0'],
  {
    stdio: 'inherit',
    env: process.env,
  }
);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!backend.killed) backend.kill('SIGTERM');
  if (!frontend.killed) frontend.kill('SIGTERM');
  process.exit(code);
}

backend.on('exit', (code) => {
  if (!shuttingDown) shutdown(code ?? 1);
});

frontend.on('exit', (code) => {
  if (!shuttingDown) shutdown(code ?? 1);
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
