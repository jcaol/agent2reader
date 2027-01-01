/**
 * The part of Cloudflare D1's binding this Worker uses. Declared here (instead of
 * pulling in all of @cloudflare/workers-types) so tests can supply a SQLite stand-in.
 */
export interface D1Result<T> {
  results: T[];
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

/** D1 refuses more than 100 bound values in one statement. */
export const MAX_PARAMS = 100;

/** Split a list so each part fits in one statement with `perItem` values each (plus `extra`). */
export function chunks<T>(items: T[], perItem: number, extra = 0): T[][] {
  const size = Math.max(1, Math.floor((MAX_PARAMS - extra) / perItem));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
