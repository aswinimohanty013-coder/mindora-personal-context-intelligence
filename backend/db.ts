import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  INITIAL_CHECKINS,
  INITIAL_INTENTIONS,
  INITIAL_MEMORIES,
} from '../frontend/data/mindoraBlueprint.ts';

export class MindoraDatabase {
  public readonly db: DatabaseSync;

  constructor(dbPath = process.env.MINDORA_DB_PATH || './data/mindora.db') {
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(dbPath, {
      timeout: 5000,
      enableForeignKeyConstraints: true,
    });

    this.configurePragmas(dbPath);
    this.initializeSchema();
  }

  private configurePragmas(dbPath: string): void {
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = NORMAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA temp_store = MEMORY;');
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        remember_me INTEGER NOT NULL DEFAULT 0,
        user_agent TEXT NOT NULL DEFAULT '',
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) STRICT;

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
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id);

      CREATE TABLE IF NOT EXISTS passkey_challenges (
        id TEXT PRIMARY KEY,
        challenge TEXT NOT NULL,
        user_id TEXT,
        flow TEXT NOT NULL,
        expires_at TEXT NOT NULL
      ) STRICT;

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
      ) STRICT;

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
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_memories_user_created ON memories(user_id, created_at DESC);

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
      ) STRICT;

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
      ) STRICT;

      CREATE TABLE IF NOT EXISTS waitlist_entries (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        primary_use TEXT NOT NULL,
        submitted_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS ai_audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        question TEXT NOT NULL,
        provider TEXT NOT NULL,
        cited_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_ai_audit_user_created ON ai_audit_logs(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_intentions_user_updated ON intentions(user_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger_pins(user_id);
    `);
  }

  public transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure
      }
      throw error;
    }
  }

  public clearUserWorkspace(userId: string): void {
    this.transaction(() => {
      this.db.prepare('DELETE FROM check_ins WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM memories WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM intentions WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM ledger_pins WHERE user_id = ?').run(userId);
    });
  }

  public seedDefaultWorkspace(userId: string): void {
    const nowIso = new Date().toISOString();
    const insertIntention = this.db.prepare(`
      INSERT OR REPLACE INTO intentions
        (user_id, id, title, target_window, created_at, status, what_actually_happened, what_changed, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertMemory = this.db.prepare(`
      INSERT OR REPLACE INTO memories
        (user_id, id, content, category, created_at, entities_json, linked_intention_id, corrected_by_user, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertCheckIn = this.db.prepare(`
      INSERT OR REPLACE INTO check_ins
        (user_id, id, intention_id, note, date, outcome_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    this.transaction(() => {
      for (const intent of INITIAL_INTENTIONS) {
        insertIntention.run(
          userId,
          intent.id,
          intent.title,
          intent.targetWindow,
          intent.createdAt,
          intent.status,
          intent.whatActuallyHappened,
          intent.whatChanged,
          nowIso
        );
      }
      for (const mem of INITIAL_MEMORIES) {
        insertMemory.run(
          userId,
          mem.id,
          mem.content,
          mem.category,
          mem.createdAt,
          JSON.stringify(mem.entities),
          mem.linkedIntentionId ?? null,
          mem.correctedByUser ? 1 : 0,
          nowIso
        );
      }
      for (const chk of INITIAL_CHECKINS) {
        insertCheckIn.run(
          userId,
          chk.id,
          chk.intentionId,
          chk.note,
          chk.date,
          chk.outcomeType,
          nowIso
        );
      }
    });
  }

  public close(): void {
    this.db.close();
  }
}

let sharedDb: MindoraDatabase | null = null;

export function getSharedDatabase(): MindoraDatabase {
  if (!sharedDb) {
    sharedDb = new MindoraDatabase();
  }
  return sharedDb;
}
