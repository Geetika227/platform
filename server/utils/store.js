import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const DATA_DIR = join(process.cwd(), "server", "data");
const USERS_FILE = join(DATA_DIR, "users.json");
const SESSIONS_FILE = join(DATA_DIR, "sessions.json");
const SQLITE_FILE = join(DATA_DIR, "app.db");

let pgPool = null; // Postgres connection pool (preferred if available)
let sqlite = null; // better-sqlite3 handle (fallback if PG not configured)

function ensureDataDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

async function initPostgres() {
  const url = process.env.DATABASE_URL || "";
  if (!url) return; // not configured
  try {
    const mod = await import("pg");
    const { Pool } = mod;
    const sslEnv = String(process.env.DATABASE_SSL ?? "true").toLowerCase();
    const sslEnabled = sslEnv === "true" || sslEnv === "1" || sslEnv === "require";
    pgPool = new Pool({ connectionString: url, ssl: sslEnabled ? { rejectUnauthorized: false } : undefined });

    // Connection test
    await pgPool.query("SELECT 1");

    // Schema
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        passwordHash TEXT NOT NULL,
        createdAt BIGINT NOT NULL,
        profile JSONB
      );
    `);
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        createdAt BIGINT NOT NULL,
        lastSeenAt BIGINT NOT NULL
      );
    `);
    await pgPool.query(`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(userId);`);

    // Seed from JSON if empty
    const { rows: cu } = await pgPool.query("SELECT COUNT(1)::int AS c FROM users");
    if ((cu?.[0]?.c ?? 0) === 0 && existsSync(USERS_FILE)) {
      try {
        const users = JSON.parse(readFileSync(USERS_FILE, "utf8"));
        if (Array.isArray(users) && users.length) {
          const insert = `INSERT INTO users (id, email, name, passwordHash, createdAt, profile)
                          VALUES ($1,$2,$3,$4,$5,$6)
                          ON CONFLICT(id) DO UPDATE SET
                            email=EXCLUDED.email,
                            name=EXCLUDED.name,
                            passwordHash=EXCLUDED.passwordHash,
                            createdAt=EXCLUDED.createdAt,
                            profile=EXCLUDED.profile`;
          for (const u of users) {
            await pgPool.query(insert, [
              String(u.id),
              String(u.email).toLowerCase(),
              String(u.name),
              String(u.passwordHash),
              Number(u.createdAt) || Date.now(),
              u.profile ? JSON.stringify(u.profile) : null,
            ]);
          }
        }
      } catch {}
    }

    const { rows: cs } = await pgPool.query("SELECT COUNT(1)::int AS c FROM sessions");
    if ((cs?.[0]?.c ?? 0) === 0 && existsSync(SESSIONS_FILE)) {
      try {
        const sessions = JSON.parse(readFileSync(SESSIONS_FILE, "utf8"));
        if (Array.isArray(sessions) && sessions.length) {
          const insert = `INSERT INTO sessions (sid, userId, createdAt, lastSeenAt)
                          VALUES ($1,$2,$3,$4)
                          ON CONFLICT(sid) DO UPDATE SET
                            userId=EXCLUDED.userId,
                            createdAt=EXCLUDED.createdAt,
                            lastSeenAt=EXCLUDED.lastSeenAt`;
          for (const s of sessions) {
            await pgPool.query(insert, [
              String(s.sid),
              String(s.userId),
              Number(s.createdAt) || Date.now(),
              Number(s.lastSeenAt) || Number(s.createdAt) || Date.now(),
            ]);
          }
        }
      } catch {}
    }
  } catch {
    pgPool = null; // if PG fails, fall back
  }
}

async function initSqlite() {
  ensureDataDir();
  try {
    const mod = await import("better-sqlite3");
    const Database = mod?.default || mod;
    sqlite = new Database(SQLITE_FILE);
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        passwordHash TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        profile TEXT
      );
      CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        userId TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        lastSeenAt INTEGER NOT NULL,
        FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(userId);
    `);

    // Seed from JSON if empty
    const countUsers = sqlite.prepare("SELECT COUNT(1) as c FROM users").get().c | 0;
    if (countUsers === 0 && existsSync(USERS_FILE)) {
      try {
        const users = JSON.parse(readFileSync(USERS_FILE, "utf8"));
        if (Array.isArray(users) && users.length) {
          const insert = sqlite.prepare(
            `INSERT INTO users (id, email, name, passwordHash, createdAt, profile)
             VALUES (@id, @email, @name, @passwordHash, @createdAt, @profile)`
          );
          const tx = sqlite.transaction((rows) => {
            for (const u of rows) {
              insert.run({
                id: String(u.id),
                email: String(u.email).toLowerCase(),
                name: String(u.name),
                passwordHash: String(u.passwordHash),
                createdAt: Number(u.createdAt) || Date.now(),
                profile: u.profile ? JSON.stringify(u.profile) : null,
              });
            }
          });
          tx(users);
        }
      } catch {}
    }

    const countSessions = sqlite.prepare("SELECT COUNT(1) as c FROM sessions").get().c | 0;
    if (countSessions === 0 && existsSync(SESSIONS_FILE)) {
      try {
        const sessions = JSON.parse(readFileSync(SESSIONS_FILE, "utf8"));
        if (Array.isArray(sessions) && sessions.length) {
          const insert = sqlite.prepare(
            `INSERT INTO sessions (sid, userId, createdAt, lastSeenAt)
             VALUES (@sid, @userId, @createdAt, @lastSeenAt)`
          );
          const tx = sqlite.transaction((rows) => {
            for (const s of rows) {
              insert.run({
                sid: String(s.sid),
                userId: String(s.userId),
                createdAt: Number(s.createdAt) || Date.now(),
                lastSeenAt: Number(s.lastSeenAt) || Number(s.createdAt) || Date.now(),
              });
            }
          });
          tx(sessions);
        }
      } catch {}
    }
  } catch {
    sqlite = null;
  }
}

// Initialize backends in order of preference: Postgres -> SQLite -> JSON
await initPostgres();
if (!pgPool) {
  await initSqlite();
}

function ensureJsonStore() {
  ensureDataDir();
  if (!existsSync(USERS_FILE)) writeFileSync(USERS_FILE, JSON.stringify([]));
  if (!existsSync(SESSIONS_FILE)) writeFileSync(SESSIONS_FILE, JSON.stringify([]));
}

/**
 * @typedef {"python" | "cpp" | "javascript"} Lang
 * @typedef {Object} NotebookCell
 * @property {string} id
 * @property {Lang} language
 * @property {string} code
 * @property {string} [stdout]
 * @property {string} [stderr]
 * @typedef {Object} Notebook
 * @property {string} id
 * @property {string} title
 * @property {number} createdAt
 * @property {number} updatedAt
 * @property {NotebookCell[]} cells
 * @typedef {Object} UserProfile
 * @property {Notebook[]} notebooks
 * @typedef {Object} UserRecord
 * @property {string} id
 * @property {string} email
 * @property {string} name
 * @property {string} passwordHash
 * @property {number} createdAt
 * @property {UserProfile} [profile]
 * @typedef {Object} SessionRecord
 * @property {string} sid
 * @property {string} userId
 * @property {number} createdAt
 * @property {number} lastSeenAt
 */

export function usingPostgres() {
  return !!pgPool;
}

/** @returns {Promise<UserRecord[]>|UserRecord[]} */
export function readUsers() {
  if (pgPool) {
    return (async () => {
      const { rows } = await pgPool.query(
        "SELECT id, email, name, passwordHash, createdAt, profile FROM users ORDER BY createdAt ASC"
      );
      return rows.map((r) => ({
        id: String(r.id),
        email: String(r.email),
        name: String(r.name),
        passwordHash: String(r.passwordhash ?? r.passwordHash),
        createdAt: Number(r.createdat ?? r.createdAt) || Date.now(),
        profile: r.profile ?? undefined,
      }));
    })();
  }
  if (sqlite) {
    const rows = sqlite
      .prepare("SELECT id, email, name, passwordHash, createdAt, profile FROM users ORDER BY createdAt ASC")
      .all();
    return rows.map((r) => ({
      id: String(r.id),
      email: String(r.email),
      name: String(r.name),
      passwordHash: String(r.passwordHash),
      createdAt: Number(r.createdAt) || Date.now(),
      profile: r.profile ? safeParseJson(r.profile, null) || undefined : undefined,
    }));
  }
  ensureJsonStore();
  const buf = readFileSync(USERS_FILE, "utf8");
  try {
    const parsed = JSON.parse(buf);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** @param {UserRecord[]} users */
export function writeUsers(users) {
  if (pgPool) {
    return (async () => {
      const client = await pgPool.connect();
      try {
        await client.query("BEGIN");
        if (users.length === 0) {
          await client.query("TRUNCATE sessions RESTART IDENTITY CASCADE");
          await client.query("TRUNCATE users RESTART IDENTITY CASCADE");
        } else {
          const ids = users.map((u) => String(u.id));
          await client.query(
            `DELETE FROM users WHERE id NOT IN (SELECT UNNEST($1::text[]))`,
            [ids]
          );
        }
        const upsert = `INSERT INTO users (id, email, name, passwordHash, createdAt, profile)
                        VALUES ($1,$2,$3,$4,$5,$6)
                        ON CONFLICT(id) DO UPDATE SET
                          email=EXCLUDED.email,
                          name=EXCLUDED.name,
                          passwordHash=EXCLUDED.passwordHash,
                          createdAt=EXCLUDED.createdAt,
                          profile=EXCLUDED.profile`;
        for (const u of users) {
          await client.query(upsert, [
            String(u.id),
            String(u.email).toLowerCase(),
            String(u.name),
            String(u.passwordHash),
            Number(u.createdAt) || Date.now(),
            u.profile ? JSON.stringify(u.profile) : null,
          ]);
        }
        await client.query("COMMIT");
      } catch (e) {
        try { await client.query("ROLLBACK"); } catch {}
        throw e;
      } finally {
        client.release();
      }
    })();
  }
  if (sqlite) {
    const upsert = sqlite.prepare(`
      INSERT INTO users (id, email, name, passwordHash, createdAt, profile)
      VALUES (@id, @email, @name, @passwordHash, @createdAt, @profile)
      ON CONFLICT(id) DO UPDATE SET
        email = excluded.email,
        name = excluded.name,
        passwordHash = excluded.passwordHash,
        createdAt = excluded.createdAt,
        profile = excluded.profile`);
    const tx = sqlite.transaction((list) => {
      const ids = list.map((u) => String(u.id));
      if (ids.length === 0) {
        sqlite.exec("DELETE FROM users");
      } else {
        const placeholders = ids.map(() => "?").join(",");
        sqlite.prepare(`DELETE FROM users WHERE id NOT IN (${placeholders})`).run(ids);
      }
      for (const u of list) {
        upsert.run({
          id: String(u.id),
          email: String(u.email).toLowerCase(),
          name: String(u.name),
          passwordHash: String(u.passwordHash),
          createdAt: Number(u.createdAt) || Date.now(),
          profile: u.profile ? JSON.stringify(u.profile) : null,
        });
      }
    });
    tx(users);
    return;
  }
  ensureJsonStore();
  writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

/** @returns {Promise<SessionRecord[]>|SessionRecord[]} */
export function readSessions() {
  if (pgPool) {
    return (async () => {
      const { rows } = await pgPool.query("SELECT sid, userId, createdAt, lastSeenAt FROM sessions");
      return rows.map((r) => ({
        sid: String(r.sid),
        userId: String(r.userid ?? r.userId),
        createdAt: Number(r.createdat ?? r.createdAt) || Date.now(),
        lastSeenAt: Number(r.lastseenat ?? r.lastSeenAt) || Number(r.createdat ?? r.createdAt) || Date.now(),
      }));
    })();
  }
  if (sqlite) {
    const rows = sqlite.prepare("SELECT sid, userId, createdAt, lastSeenAt FROM sessions").all();
    return rows.map((r) => ({
      sid: String(r.sid),
      userId: String(r.userId),
      createdAt: Number(r.createdAt) || Date.now(),
      lastSeenAt: Number(r.lastSeenAt) || Number(r.createdAt) || Date.now(),
    }));
  }
  ensureJsonStore();
  const buf = readFileSync(SESSIONS_FILE, "utf8");
  try {
    const parsed = JSON.parse(buf);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** @param {SessionRecord[]} sessions */
export function writeSessions(sessions) {
  if (pgPool) {
    return (async () => {
      const client = await pgPool.connect();
      try {
        await client.query("BEGIN");
        if (sessions.length === 0) {
          await client.query("TRUNCATE sessions RESTART IDENTITY CASCADE");
        } else {
          const sids = sessions.map((s) => String(s.sid));
          await client.query(
            `DELETE FROM sessions WHERE sid NOT IN (SELECT UNNEST($1::text[]))`,
            [sids]
          );
        }
        const upsert = `INSERT INTO sessions (sid, userId, createdAt, lastSeenAt)
                        VALUES ($1,$2,$3,$4)
                        ON CONFLICT(sid) DO UPDATE SET
                          userId=EXCLUDED.userId,
                          createdAt=EXCLUDED.createdAt,
                          lastSeenAt=EXCLUDED.lastSeenAt`;
        for (const s of sessions) {
          await client.query(upsert, [
            String(s.sid),
            String(s.userId),
            Number(s.createdAt) || Date.now(),
            Number(s.lastSeenAt) || Number(s.createdAt) || Date.now(),
          ]);
        }
        await client.query("COMMIT");
      } catch (e) {
        try { await client.query("ROLLBACK"); } catch {}
        throw e;
      } finally {
        client.release();
      }
    })();
  }
  if (sqlite) {
    const upsert = sqlite.prepare(`
      INSERT INTO sessions (sid, userId, createdAt, lastSeenAt)
      VALUES (@sid, @userId, @createdAt, @lastSeenAt)
      ON CONFLICT(sid) DO UPDATE SET
        userId = excluded.userId,
        createdAt = excluded.createdAt,
        lastSeenAt = excluded.lastSeenAt`);
    const tx = sqlite.transaction((list) => {
      const sids = list.map((s) => String(s.sid));
      if (sids.length === 0) {
        sqlite.exec("DELETE FROM sessions");
      } else {
        const placeholders = sids.map(() => "?").join(",");
        sqlite.prepare(`DELETE FROM sessions WHERE sid NOT IN (${placeholders})`).run(sids);
      }
      for (const s of list) {
        upsert.run({
          sid: String(s.sid),
          userId: String(s.userId),
          createdAt: Number(s.createdAt) || Date.now(),
          lastSeenAt: Number(s.lastSeenAt) || Number(s.createdAt) || Date.now(),
        });
      }
    });
    tx(sessions);
    return;
  }
  ensureJsonStore();
  writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2));
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, passwordHash) {
  const [algo, salt, stored] = String(passwordHash || "").split("$");
  if (algo !== "scrypt" || !salt || !stored) return false;
  const hash = scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function newId(prefix = "id") {
  return `${prefix}_${randomBytes(12).toString("hex")}`;
}

export function defaultProfile() {
  const now = Date.now();
  return {
    notebooks: [
      {
        id: newId("nbk"),
        title: "Untitled Notebook",
        createdAt: now,
        updatedAt: now,
        cells: [{ id: newId("cell"), language: "python", code: "print('Hello from Python!')" }],
      },
    ],
  };
}

export function normalizeProfile(user) {
  let updated = false;
  if (!user.profile) {
    user.profile = defaultProfile();
    return true;
  }
  if (!Array.isArray(user.profile.notebooks)) {
    user.profile.notebooks = defaultProfile().notebooks;
    return true;
  }
  for (const notebook of user.profile.notebooks) {
    if (!notebook || !Array.isArray(notebook.cells)) {
      notebook.cells = [{ id: newId("cell"), language: "python", code: "print('Hello from Python!')" }];
      updated = true;
    }
  }
  return updated;
}

function safeParseJson(value, fallback) {
  try {
    return JSON.parse(String(value));
  } catch {
    return fallback;
  }
}
