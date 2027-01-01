// A D1 stand-in on Node's built-in SQLite, for tests: same SQL dialect as D1.
// Loaded with require: Vite 5 does not know `node:sqlite` as a built-in.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { DatabaseSync as Db } from "node:sqlite";
import type { D1Database, D1PreparedStatement } from "../src/cloud/d1";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

/** D1's limit for one row, everything in it counted. SQLite's own default is far higher. */
export const D1_MAX_ROW_BYTES = 2_000_000;

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const migrations = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();

export function migrate(raw: Db, files: string[]): void {
  for (const m of files) raw.exec(readFileSync(new URL(m, MIGRATIONS), "utf8"));
}

/** Refuse a too large row as D1 does. `lc` counts as stored, whoever folded it. */
function limitRows(raw: Db): void {
  const bytes = ["kb", "path", "sig", "meta", "content", "lc"].map((c) => `length(CAST(NEW.${c} AS BLOB))`).join(" + ");
  for (const event of ["INSERT", "UPDATE"]) {
    raw.exec(`CREATE TEMP TRIGGER pages_${event} BEFORE ${event} ON pages WHEN ${bytes} > ${D1_MAX_ROW_BYTES}
      BEGIN SELECT RAISE(ABORT, 'D1_ERROR: string or blob too big: SQLITE_TOOBIG'); END`);
  }
}

/** `upTo`: only the first migrations, for a database from an earlier version. */
export function sqliteD1(upTo = migrations.length): D1Database & { raw: Db; statements: number; upgrade(): void } {
  const raw = new DatabaseSync(":memory:");
  migrate(raw, migrations.slice(0, upTo));
  limitRows(raw);
  const db = {
    raw,
    statements: 0,
    /** Apply the migrations left out by `upTo`, as an existing deployment does. */
    upgrade() {
      migrate(raw, migrations.slice(upTo));
    },
    prepare(sql: string): D1PreparedStatement {
      let values: unknown[] = [];
      const st: D1PreparedStatement & { exec(): unknown } = {
        bind(...v: unknown[]) {
          if (v.length > 100) throw new Error("too many SQL variables");
          values = v;
          return st;
        },
        async first<T>() {
          db.statements += 1;
          return (raw.prepare(sql).get(...(values as never[])) as T) ?? null;
        },
        async all<T>() {
          db.statements += 1;
          return { results: raw.prepare(sql).all(...(values as never[])) as T[] };
        },
        async run() {
          return st.exec();
        },
        exec() {
          db.statements += 1;
          return raw.prepare(sql).run(...(values as never[]));
        },
      };
      return st;
    },
    async batch(statements: D1PreparedStatement[]) {
      raw.exec("BEGIN");
      try {
        const out = statements.map((s) => (s as unknown as { exec(): unknown }).exec());
        raw.exec("COMMIT");
        return out;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return db;
}
