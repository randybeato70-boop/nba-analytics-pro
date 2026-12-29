import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiCache } from "@/db/schema";

let ready: Promise<void> | null = null;

function ensureTable(): Promise<void> {
  if (!ready) {
    ready = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS api_cache (
          key text PRIMARY KEY,
          payload jsonb NOT NULL,
          expires_at timestamptz NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now()
        )`,
      )
      .then(() => undefined)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

const pending = new Map<string, Promise<unknown>>();

async function upsert(key: string, payload: unknown, ttlSec: number) {
  const expiresAt = new Date(Date.now() + ttlSec * 1000);
  await db
    .insert(apiCache)
    .values({ key, payload, expiresAt, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: apiCache.key,
      set: { payload, expiresAt, updatedAt: new Date() },
    });
}

/**
 * Devuelve el valor cacheado si no ha expirado; si no, ejecuta `loader`,
 * guarda el resultado y lo devuelve. Si el loader falla y hay un valor viejo,
 * se sirve el valor viejo (stale-if-error).
 */
export async function cached<T>(
  key: string,
  ttlSec: number | ((v: T) => number),
  loader: () => Promise<T>,
  opts?: { force?: boolean },
): Promise<T> {
  await ensureTable();
  const rows = await db
    .select()
    .from(apiCache)
    .where(eq(apiCache.key, key))
    .limit(1);
  const row = rows[0];
  if (row && !opts?.force && row.expiresAt.getTime() > Date.now()) {
    return row.payload as T;
  }
  const inflight = pending.get(key);
  if (inflight) return inflight as Promise<T>;

  const p = (async () => {
    try {
      const value = await loader();
      const ttl = typeof ttlSec === "function" ? ttlSec(value) : ttlSec;
      await upsert(key, value, ttl);
      return value;
    } catch (e) {
      if (row) return row.payload as T;
      throw e;
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, p);
  return p;
}

export async function setValue(key: string, value: unknown, ttlSec = 86400 * 30) {
  await ensureTable();
  await upsert(key, value, ttlSec);
}

export async function getValue<T>(key: string): Promise<T | null> {
  await ensureTable();
  const rows = await db
    .select()
    .from(apiCache)
    .where(eq(apiCache.key, key))
    .limit(1);
  return rows[0] ? (rows[0].payload as T) : null;
}

export async function cacheCount(): Promise<number> {
  await ensureTable();
  const r = await db.execute(sql`SELECT count(*)::int AS n FROM api_cache`);
  const row = r.rows[0] as { n: number } | undefined;
  return row?.n ?? 0;
}
