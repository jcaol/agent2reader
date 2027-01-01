import { ApiError, type Gateway, NetworkError } from "./api";
import { nameOf } from "./attachments";
import * as disk from "./files-db";

/** A copy the server confirmed this recently is shown without asking again. */
export const FRESH_MS = 10 * 60_000;
/** With a copy at hand, the server gets this long to say that there is a newer one. */
const COPY_WAIT_MS = 3_000;
/** Pictures fetched at the same time. The server sends one person eight at most. */
export const MAX_AT_ONCE = 4;
/** What passes by itself: too many at once, a storage or a tunnel with a hiccup. Asked once more after this. */
const RETRY_MS = 2_000;
const PASSING = [429, 502, 503, 504];

/** This KB's files are not served: its owner switched that off, or the gateway cannot serve any. */
export class FilesOff extends Error {}

export interface LoaderOptions {
  gateway: Pick<Gateway, "file" | "allKbs">;
  connId: string;
  kb: string;
  /** May this device keep a copy now? Not without storage, and not for a connection being removed. */
  mayKeep: () => boolean;
  /** The server no longer knows this KB, or not for this person. */
  onGone: () => void;
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The files of one connection: from this device when it has them, else from the server. */
export class AttachmentLoader {
  private asked: { at: number; on: Promise<boolean | undefined> } | null = null;
  private readonly underWay = new Map<string, Promise<Blob>>();
  private free = MAX_AT_ONCE;
  private waiting: { wanted: () => boolean; start: (go: boolean) => void }[] = [];

  constructor(private readonly opts: LoaderOptions) {}

  /** Whether the server has files for this KB; undefined when it cannot be asked now. */
  on(): Promise<boolean | undefined> {
    if (this.asked && Date.now() - this.asked.at < FRESH_MS) return this.asked.on;
    const on = this.opts.gateway.allKbs().then(
      (all) => {
        const info = all.find((k) => k.name === this.opts.kb);
        if (!info) this.opts.onGone();
        if (!info || info.available === false) return undefined;
        // Switched off: what was kept while it was on goes.
        if (!info.attachments) void disk.clearFiles(this.opts.connId).catch(() => undefined);
        return !!info.attachments;
      },
      () => undefined,
    );
    const asked = { at: Date.now(), on };
    this.asked = asked;
    void on.then((known) => {
      if (known === undefined && this.asked === asked) this.asked = null;
    });
    return on;
  }

  /**
   * The file `file` stands for on `page`. A name means the nearest file of that name, so the page's
   * folder is part of what the copy is called.
   */
  get(page: string, file: string): Promise<Blob> {
    const key = `${page.slice(0, page.lastIndexOf("/") + 1)}\n${file}`;
    let work = this.underWay.get(key);
    if (!work) {
      work = this.load(page, file, key).finally(() => this.underWay.delete(key));
      this.underWay.set(key, work);
    }
    return work;
  }

  /** As `get`, in turn with the other pictures of the page; null when it was no longer `wanted` by then. */
  async inTurn(page: string, file: string, wanted: () => boolean): Promise<Blob | null> {
    if (this.free > 0) this.free -= 1;
    else if (!(await new Promise<boolean>((start) => this.waiting.push({ wanted, start })))) return null;
    try {
      return await this.get(page, file);
    } finally {
      this.nextTurn();
    }
  }

  private nextTurn(): void {
    for (let next = this.waiting.shift(); next; next = this.waiting.shift()) {
      const go = next.wanted();
      next.start(go);
      if (go) return;
    }
    this.free += 1;
  }

  private async load(page: string, file: string, key: string): Promise<Blob> {
    const { connId } = this.opts;
    const copy = await disk.loadFile(connId, key).catch(() => undefined);
    const shown = copy && new Blob([copy.bytes], { type: copy.type });
    if (shown && Date.now() - copy.checked < FRESH_MS) {
      void disk.touchFile(connId, key, false).catch(() => undefined);
      return shown;
    }
    const fresh = this.fetch(page, file, key, copy?.etag);
    if (!shown) return (await fresh)!;
    const kept = fresh.then(
      (newer) => newer ?? shown,
      (error: unknown) => {
        // Only when the server says there is no such file (any more). Not reached is not gone.
        if (error instanceof FilesOff || (error instanceof ApiError && [404, 413, 415].includes(error.status))) throw error;
        return shown;
      },
    );
    return Promise.race([kept, pause(COPY_WAIT_MS).then(() => shown)]);
  }

  /** From the server; null when the copy with this `etag` is still right. */
  private async fetch(page: string, file: string, key: string, etag: string | undefined): Promise<Blob | null> {
    const { gateway, connId, mayKeep } = this.opts;
    if ((await this.on()) === false) throw new FilesOff();
    const ask = () => gateway.file(page, file, etag || undefined);
    try {
      const got = await ask().catch(async (error: unknown) => {
        if (!(error instanceof ApiError) || !PASSING.includes(error.status)) throw error;
        await pause(RETRY_MS);
        return ask();
      });
      if (!got) {
        void disk.touchFile(connId, key, true).catch(() => undefined);
        return null;
      }
      // Kept if there is room. Without a copy it is shown all the same.
      void disk.saveFile(connId, key, got, mayKeep).catch(() => undefined);
      return new Blob([got.bytes], { type: got.type });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        if (error.code === "unknown_kb") this.opts.onGone();
        if (error.code === "attachments_off") this.asked = { at: Date.now(), on: Promise.resolve(false) };
        void disk.dropFile(connId, key).catch(() => undefined);
        if (error.code === "attachments_off") throw new FilesOff();
      }
      throw error;
    }
  }
}

/** Is trying again of any use? */
export const mayPass = (error: unknown): boolean => error instanceof NetworkError || (error instanceof ApiError && (error.status >= 500 || error.status === 429 || error.status === 401));

/** Hand a file to the browser's own download, under the name it has in the KB. */
export function saveAs(blob: Blob, file: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nameOf(file);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
