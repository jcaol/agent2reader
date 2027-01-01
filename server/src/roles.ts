/* Runtime-neutral (no Node module): shared with the Cloudflare Worker. See users.ts. */

export const ROLES = ["admin", "editor", "reader"] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  name: string;
  role: Role;
  /** KB names; null = every KB (admins). */
  kbs: string[] | null;
  passwordHash: string;
}

/** Whoever a request acts for. */
export interface Principal {
  name: string;
  role: Role;
  kbs: Set<string> | null;
}

export const USER_NAME = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;
export const KB_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function canRead(who: Principal, kb: string): boolean {
  return who.kbs === null || who.kbs.has(kb);
}

export function canSave(who: Principal, kb: string): boolean {
  return who.role !== "reader" && canRead(who, kb);
}

export function principalOf(user: User): Principal {
  return { name: user.name, role: user.role, kbs: user.role === "admin" || user.kbs === null ? null : new Set(user.kbs) };
}
