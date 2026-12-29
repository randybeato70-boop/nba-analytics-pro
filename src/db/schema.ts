import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Caché genérica clave/valor (equivalente a la caché SQLite de la versión Python).
 * Guarda respuestas de ESPN / The Odds API para no agotar límites de peticiones.
 */
export const apiCache = pgTable("api_cache", {
  key: text("key").primaryKey(),
  payload: jsonb("payload").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
