import { createContext, type ReactNode, useContext } from "react";
import type { Gateway } from "../lib/api";
import type { AttachmentLoader } from "../lib/attachment-loader";
import type { KbIndex } from "../lib/kb";
import type { Mark } from "../lib/marks";
import type { SessionState } from "../lib/session";
import type { Settings, SettingsPatch } from "../lib/settings";
import type { SyncProgress } from "../lib/sync";
import type { Connection, PagePayload } from "../lib/types";

export interface SyncState {
  phase: "idle" | "loading" | "syncing" | "offline" | "error";
  progress?: SyncProgress;
  error?: string;
  /** With "error": the server has not read this KB completely yet, so there is nothing to set right here. */
  notReady?: boolean;
  syncedAt?: number;
}

export interface AppCtx {
  settings: Settings;
  /** Change settings; pass a function when the change builds on the current value (a list, `ask`). */
  update: (patch: SettingsPatch) => void;
  conn: Connection | undefined;
  gateway: Gateway | null;
  kb: KbIndex | null;
  /** Page bodies held on this device. Read `rev` to re-render when it changes. */
  contents: Map<string, PagePayload>;
  rev: number;
  sync: SyncState;
  syncNow: () => void;
  /** Say something about a view that is no longer there to say it, until it is read. */
  tell: (message: ReactNode) => void;
  /** The page's content, fetching and keeping it when it is not on the device yet (raw pages). */
  ensurePage: (path: string) => Promise<string | undefined>;
  /** The pictures and other files of this KB; null without a connection. */
  attachments: AttachmentLoader | null;
  /** Resolves once every page body on this device is in `contents`. */
  whenLoaded: () => Promise<void>;
  starred: string[];
  toggleStar: (path: string) => void;
  recents: string[];
  noteOpened: (path: string) => void;
  openSwitcher: () => void;
  session: SessionState;
  logout: () => void;
  /** Remove a connection's copy from this device, its sync stopped first. False when the browser refused. */
  forget: (connId: string) => Promise<boolean>;
  /** Pages that arrived since the previous visit (see lib/visits). */
  fresh: Set<string>;
  /** When the previous visit ended (ms), 0 when unknown. */
  freshSince: number;
  markSeen: () => void;
  /** This connection's highlights, kept only on this device. */
  marks: Mark[];
  putMark: (mark: Mark) => void;
  removeMark: (id: string) => void;
}

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp outside <App>");
  return ctx;
}
