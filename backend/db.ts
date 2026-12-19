import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { Pool } from 'pg';
import {
  INITIAL_CHECKINS,
  INITIAL_INTENTIONS,
  INITIAL_MEMORIES,
} from '../frontend/data/mindoraBlueprint.ts';

export type SqlParam = string | number | null;
export type DatabaseDriver = 'postgres' | 'sqlite';

export interface DbExecutor {
  queryAll<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  execute(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
}

export interface MindoraDatabaseOptions {
  dbPath?: string;
  connectionString?: string;
}

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');

/**
 * Converts positional `?` SQLite parameters into PostgreSQL `$1, $2, ...` placeholders
 * while leaving `?` characters inside single-quoted string literals untouched.
 */
export function convertPlaceholdersToPg(sql: string): string {
  let out = '';
  let paramIndex = 0;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (!inSingleQuote && ch === '?') {
      paramIndex += 1;
      out += `$${paramIndex}`;
      continue;
    }

    out += ch;
  }

  return out;
}

function buildSchemaSql(strictMode: boolean): string {
  const strict = strictMode ? ' STRICT' : '';
  return `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )${strict};

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      remember_me INTEGER NOT NULL DEFAULT 0,
      user_agent TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )${strict};

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      credential_id TEXT NOT NULL UNIQUE,
      public_key_spki TEXT NOT NULL,
      counter INTEGER NOT NULL DEFAULT 0,
      transports_json TEXT NOT NULL DEFAULT '[]',
      label TEXT NOT NULL DEFAULT 'Device Passkey',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )${strict};

    CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id);

    CREATE TABLE IF NOT EXISTS passkey_challenges (
      id TEXT PRIMARY KEY,
      challenge TEXT NOT NULL,
      user_id TEXT,
      flow TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )${strict};

    CREATE TABLE IF NOT EXISTS intentions (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_window TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL,
      what_actually_happened TEXT NOT NULL,
      what_changed TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )${strict};

    CREATE TABLE IF NOT EXISTS memories (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      content TEXT NOT NULL,
      category TEXT NOT NULL,
      created_at TEXT NOT NULL,
      entities_json TEXT NOT NULL,
      linked_intention_id TEXT,
      corrected_by_user INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )${strict};

    CREATE INDEX IF NOT EXISTS idx_memories_user_created ON memories(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_memories_user_intention ON memories(user_id, linked_intention_id);

    CREATE TABLE IF NOT EXISTS check_ins (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      intention_id TEXT NOT NULL,
      note TEXT NOT NULL,
      date TEXT NOT NULL,
      outcome_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id, intention_id) REFERENCES intentions(user_id, id) ON DELETE CASCADE
    )${strict};

    CREATE INDEX IF NOT EXISTS idx_checkins_user_intention ON check_ins(user_id, intention_id);

    CREATE TABLE IF NOT EXISTS ledger_pins (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      folio_id TEXT NOT NULL,
      lens TEXT NOT NULL,
      horizon TEXT NOT NULL,
      frame_style TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )${strict};

    CREATE TABLE IF NOT EXISTS waitlist_entries (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      primary_use TEXT NOT NULL,
      submitted_at TEXT NOT NULL
    )${strict};

    CREATE TABLE IF NOT EXISTS ai_audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      question TEXT NOT NULL,
      provider TEXT NOT NULL,
      cited_ids_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )${strict};

    CREATE INDEX IF NOT EXISTS idx_ai_audit_user_created ON ai_audit_logs(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_intentions_user_updated ON intentions(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger_pins(user_id);
  `;
}

function resolvePgPoolConfig(rawConnectionString: string): {
  connectionString: string;
  ssl: false | { rejectUnauthorized: boolean };
} {
  try {
    const parsed = new URL(rawConnectionString);
    const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
    const host = parsed.hostname.toLowerCase();
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';

    // Remove sslmode from URL so pg does not override the explicit ssl config below
    parsed.searchParams.delete('sslmode');
    const cleanedUrl = parsed.toString();

    if (sslMode === 'disable' || (isLocalHost && sslMode !== 'require')) {
      return { connectionString: cleanedUrl, ssl: false };
    }

    return {
      connectionString: cleanedUrl,
      ssl: { rejectUnauthorized: false },
    };
  } catch {
    return {
      connectionString: rawConnectionString,
      ssl: { rejectUnauthorized: false },
    };
  }
}

export class MindoraDatabase implements DbExecutor {
  public readonly driver: DatabaseDriver;
  private readonly sqliteTargetPath: string | null = null;
  private readonly pgConnectionString: string | null = null;

  private sqliteDb: DatabaseSync | null = null;
  private pgPool: Pool | null = null;
  private sqliteTxQueue: Promise<void> = Promise.resolve();
  private readonly initPromise: Promise<void>;
  private closed = false;

  constructor(options?: string | MindoraDatabaseOptions) {
    if (typeof options === 'string') {
      if (
        options.startsWith('postgres://') ||
        options.startsWith('postgresql://')
      ) {
        this.driver = 'postgres';
        this.pgConnectionString = options;
      } else {
        this.driver = 'sqlite';
        this.sqliteTargetPath = options;
      }
    } else {
      const conn = options?.connectionString?.trim() || process.env.DATABASE_URL?.trim();
      if (conn && !options?.dbPath) {
        this.driver = 'postgres';
        this.pgConnectionString = conn;
      } else {
        this.driver = 'sqlite';
        const defaultPath =
          process.env.VERCEL === '1'
            ? '/tmp/mindora.db'
            : path.resolve(PROJECT_ROOT, 'data/mindora.db');
        this.sqliteTargetPath =
          options?.dbPath?.trim() || process.env.MINDORA_DB_PATH?.trim() || defaultPath;
      }
    }

    this.initPromise = this.initialize();
  }

  private async initialize(): Promise<void> {
    if (this.driver === 'postgres') {
      await this.initializePostgres();
    } else {
      await this.initializeSqlite();
    }
  }

  private async initializePostgres(): Promise<void> {
    const pgConfig = resolvePgPoolConfig(this.pgConnectionString!);
    const pool = new Pool({
      connectionString: pgConfig.connectionString,
      ssl: pgConfig.ssl,
      max: Number(process.env.PG_POOL_MAX || (process.env.VERCEL === '1' ? 3 : 10)),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

    pool.on('error', (err) => {
      if (process.env.NODE_ENV !== 'test') {
        console.error('[Mindora Postgres Pool Error]', err);
      }
    });

    this.pgPool = pool;
    const client = await pool.connect();
    try {
      await client.query(buildSchemaSql(false));
    } finally {
      client.release();
    }
  }

  private async initializeSqlite(): Promise<void> {
    const target = this.sqliteTargetPath!;
    if (target !== ':memory:') {
      const resolved = path.isAbsolute(target) ? target : path.resolve(PROJECT_ROOT, target);
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    const resolvedTarget =
      target === ':memory:' || path.isAbsolute(target)
        ? target
        : path.resolve(PROJECT_ROOT, target);

    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(resolvedTarget, {
      timeout: 5000,
      enableForeignKeyConstraints: true,
    });

    if (resolvedTarget !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
    }
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA temp_store = MEMORY;');
    db.exec(buildSchemaSql(true));
    this.sqliteDb = db;
  }

  public async ready(): Promise<void> {
    await this.initPromise;
  }

  public async healthCheck(): Promise<{ ok: boolean; engine: string }> {
    try {
      await this.ready();
      if (this.driver === 'postgres') {
        await this.pgPool!.query('SELECT 1');
        return { ok: true, engine: 'postgres' };
      }
      this.sqliteDb!.prepare('SELECT 1').get();
      return { ok: true, engine: 'sqlite-wal' };
    } catch {
      return {
        ok: false,
        engine: this.driver === 'postgres' ? 'postgres' : 'sqlite-wal',
      };
    }
  }

  public async queryAll<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T[]> {
    await this.ready();
    if (this.driver === 'postgres') {
      const res = await this.pgPool!.query(convertPlaceholdersToPg(sql), params);
      return res.rows as T[];
    }
    return this.sqliteDb!.prepare(sql).all(...(params as SQLInputValue[])) as unknown as T[];
  }

  public async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: SqlParam[] = []
  ): Promise<T | undefined> {
    await this.ready();
    if (this.driver === 'postgres') {
      const res = await this.pgPool!.query(convertPlaceholdersToPg(sql), params);
      return (res.rows[0] as T | undefined) ?? undefined;
    }
    return this.sqliteDb!.prepare(sql).get(...(params as SQLInputValue[])) as unknown as
      | T
      | undefined;
  }

  public async execute(
    sql: string,
    params: SqlParam[] = []
  ): Promise<{ changes: number }> {
    await this.ready();
    if (this.driver === 'postgres') {
      const res = await this.pgPool!.query(convertPlaceholdersToPg(sql), params);
      return { changes: Number(res.rowCount ?? 0) };
    }
    const res = this.sqliteDb!.prepare(sql).run(...(params as SQLInputValue[]));
    return { changes: Number(res.changes ?? 0) };
  }

  public async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    await this.ready();

    if (this.driver === 'postgres') {
      const client = await this.pgPool!.connect();
      const txExecutor: DbExecutor = {
        queryAll: async <R = Record<string, unknown>>(sql: string, params: SqlParam[] = []) => {
          const res = await client.query(convertPlaceholdersToPg(sql), params);
          return res.rows as R[];
        },
        queryOne: async <R = Record<string, unknown>>(sql: string, params: SqlParam[] = []) => {
          const res = await client.query(convertPlaceholdersToPg(sql), params);
          return (res.rows[0] as R | undefined) ?? undefined;
        },
        execute: async (sql: string, params: SqlParam[] = []) => {
          const res = await client.query(convertPlaceholdersToPg(sql), params);
          return { changes: Number(res.rowCount ?? 0) };
        },
      };

      try {
        await client.query('BEGIN');
        const result = await fn(txExecutor);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Ignore rollback failure
        }
        throw error;
      } finally {
        client.release();
      }
    }

    // Serialize SQLite transactions so concurrent async handlers never nest BEGIN IMMEDIATE
    const runTx = async (): Promise<T> => {
      const db = this.sqliteDb!;
      const txExecutor: DbExecutor = {
        queryAll: async <R = Record<string, unknown>>(sql: string, params: SqlParam[] = []) =>
          db.prepare(sql).all(...(params as SQLInputValue[])) as unknown as R[],
        queryOne: async <R = Record<string, unknown>>(sql: string, params: SqlParam[] = []) =>
          db.prepare(sql).get(...(params as SQLInputValue[])) as unknown as R | undefined,
        execute: async (sql: string, params: SqlParam[] = []) => {
          const res = db.prepare(sql).run(...(params as SQLInputValue[]));
          return { changes: Number(res.changes ?? 0) };
        },
      };

      db.exec('BEGIN IMMEDIATE;');
      try {
        const result = await fn(txExecutor);
        db.exec('COMMIT;');
        return result;
      } catch (error) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // Ignore rollback failure
        }
        throw error;
      }
    };

    const previous = this.sqliteTxQueue;
    let releaseQueue!: () => void;
    this.sqliteTxQueue = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });

    await previous;
    try {
      return await runTx();
    } finally {
      releaseQueue();
    }
  }

  public async purgeExpiredAuthTokens(nowIso = new Date().toISOString()): Promise<void> {
    await this.execute('DELETE FROM sessions WHERE expires_at <= ?', [nowIso]);
    await this.execute('DELETE FROM passkey_challenges WHERE expires_at <= ?', [nowIso]);
  }

  public async clearUserWorkspace(userId: string): Promise<void> {
    await this.transaction(async (tx) => {
      await tx.execute('DELETE FROM check_ins WHERE user_id = ?', [userId]);
      await tx.execute('DELETE FROM memories WHERE user_id = ?', [userId]);
      await tx.execute('DELETE FROM intentions WHERE user_id = ?', [userId]);
      await tx.execute('DELETE FROM ledger_pins WHERE user_id = ?', [userId]);
    });
  }

  public async seedDefaultWorkspace(userId: string): Promise<void> {
    const nowIso = new Date().toISOString();
    const intentionSql = `
      INSERT INTO intentions
        (user_id, id, title, target_window, created_at, status, what_actually_happened, what_changed, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, id) DO UPDATE SET
        title = excluded.title,
        target_window = excluded.target_window,
        created_at = excluded.created_at,
        status = excluded.status,
        what_actually_happened = excluded.what_actually_happened,
        what_changed = excluded.what_changed,
        updated_at = excluded.updated_at
    `;
    const memorySql = `
      INSERT INTO memories
        (user_id, id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, id) DO UPDATE SET
        content = excluded.content,
        category = excluded.category,
        created_at = excluded.created_at,
        entities_json = excluded.entities_json,
        linked_intention_id = excluded.linked_intention_id,
        corrected_by_user = excluded.corrected_by_user,
        updated_at = excluded.updated_at
    `;
    const checkInSql = `
      INSERT INTO check_ins
        (user_id, id, intention_id, note, date, outcome_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, id) DO UPDATE SET
        intention_id = excluded.intention_id,
        note = excluded.note,
        date = excluded.date,
        outcome_type = excluded.outcome_type,
        created_at = excluded.created_at
    `;

    await this.transaction(async (tx) => {
      for (const intent of INITIAL_INTENTIONS) {
        await tx.execute(intentionSql, [
          userId,
          intent.id,
          intent.title,
          intent.targetWindow,
          intent.createdAt,
          intent.status,
          intent.whatActuallyHappened,
          intent.whatChanged,
          nowIso,
        ]);
      }
      for (const mem of INITIAL_MEMORIES) {
        await tx.execute(memorySql, [
          userId,
          mem.id,
          mem.content,
          mem.category,
          mem.createdAt,
          JSON.stringify(mem.entities),
          mem.linkedIntentionId ?? null,
          mem.correctedByUser ? 1 : 0,
          nowIso,
        ]);
      }
      for (const chk of INITIAL_CHECKINS) {
        await tx.execute(checkInSql, [
          userId,
          chk.id,
          chk.intentionId,
          chk.note,
          chk.date,
          chk.outcomeType,
          nowIso,
        ]);
      }
    });
  }

  public async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.initPromise;
    } catch {
      // Ignore initialization errors on close
    }
    if (this.pgPool) {
      await this.pgPool.end();
      this.pgPool = null;
    }
    if (this.sqliteDb) {
      this.sqliteDb.close();
      this.sqliteDb = null;
    }
  }
}

let sharedDb: MindoraDatabase | null = null;

export function getSharedDatabase(): MindoraDatabase {
  if (!sharedDb) {
    sharedDb = new MindoraDatabase();
  }
  return sharedDb;
}
