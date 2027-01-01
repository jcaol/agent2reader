import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";

import { typeOf } from "../../src/lib/attachments";
import { MARKDOWN_EXT } from "../../src/lib/links";
export { type Entry, type Source, safeRelative } from "./entry.js";
import { decodeText, type Entry, SKIP_DIRS, type Source, safeRelative } from "./entry.js";
import type { Opened } from "./files.js";

/** Of a file that is sent, this much is in memory at a time. */
const PIECE_BYTES = 65_536;

/**
 * A folder on this machine: an Obsidian vault, a git checkout, any Markdown tree.
 * Symbolic links are not followed, so nothing outside the folder can be served.
 */
export class FolderSource implements Source {
  private resolved: string | null = null;
  private shut: string[] = [];
  private others: string[] = [];

  constructor(private readonly root: string) {}

  /** Kept once it resolves; a folder that is not there yet (a late mount) is looked for again. */
  private async rootReal(): Promise<string> {
    return (this.resolved ??= await realpath(this.root));
  }

  describe(): string {
    return `folder ${this.root}`;
  }

  async topLevel(): Promise<string[]> {
    const items = await readdir(await this.rootReal(), { withFileTypes: true });
    return items.map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
  }

  async list(): Promise<Entry[]> {
    const root = await this.rootReal();
    const out: Entry[] = [];
    const shut: string[] = [];
    const others: string[] = [];
    const code = (e: unknown) => (e as NodeJS.ErrnoException).code ?? "";
    const walk = async (dir: string, rel: string) => {
      const items = await readdir(dir, { withFileTypes: true }).catch((e: unknown) => {
        // One folder of somebody else's (`lost+found`, a container's data) does not cost the rest.
        if (!rel || !["EACCES", "EPERM", "ENOENT"].includes(code(e))) throw e;
        if (code(e) !== "ENOENT") shut.push(rel);
        return [];
      });
      for (const item of items) {
        if (item.isSymbolicLink()) continue;
        const path = rel ? `${rel}/${item.name}` : item.name;
        if (item.isDirectory()) {
          if (!SKIP_DIRS.has(item.name)) await walk(join(dir, item.name), path);
        } else if (item.isFile() && MARKDOWN_EXT.test(item.name)) {
          const st = await lstat(join(dir, item.name)).catch((e: unknown) => {
            if (code(e) === "ENOENT") return null; // deleted since the folder was read
            throw e;
          });
          if (!st) continue;
          out.push({
            path,
            sig: `${st.size}-${Math.round(st.mtimeMs)}`,
            size: st.size,
            modified: st.mtime.toISOString(),
          });
        } else if (item.isFile() && typeOf(item.name)) others.push(path); // looked at when somebody asks for it
      }
    };
    await walk(root, "");
    this.shut = shut;
    this.others = others;
    return out;
  }

  closed(): string[] {
    return this.shut;
  }

  attachments(): string[] {
    return this.others;
  }

  async open(path: string, sig: string | undefined, max: number): Promise<Opened> {
    const root = await this.rootReal();
    const full = join(root, ...path.split("/"));
    // Not through a link, and not waiting for one that is a pipe by now.
    const file = await open(full, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)).catch((e: unknown) => {
      if (["ENOENT", "ENOTDIR", "ELOOP"].includes((e as NodeJS.ErrnoException).code ?? "")) return null;
      throw e;
    });
    if (!file) return { state: "missing" };
    let kept = false;
    try {
      const st = await file.stat();
      // A folder on the way may have become a link since the listing. Asked after the file is
      // open, and about the very file that is: nothing can be put in its place in between.
      const there = (await realpath(full).catch(() => "")) === full ? await lstat(full).catch(() => null) : null;
      if (!st.isFile() || !there || there.ino !== st.ino || there.dev !== st.dev) return { state: "missing" };
      const now = `${st.size}-${Math.round(st.mtimeMs)}`;
      if (sig === now) return { state: "unchanged" };
      if (st.size > max) return { state: "large" };
      kept = true;
      let at = 0;
      const body = new ReadableStream<Uint8Array>(
        {
          async pull(controller) {
            try {
              const { bytesRead, buffer } = await file.read(new Uint8Array(Math.min(PIECE_BYTES, st.size - at) || 1), 0, Math.min(PIECE_BYTES, st.size - at), at);
              if (!bytesRead && at < st.size) throw new Error("the file became shorter while it was read");
              at += bytesRead;
              if (bytesRead) controller.enqueue(buffer.subarray(0, bytesRead));
              if (at < st.size) return;
              await file.close();
              controller.close();
            } catch (e) {
              await file.close().catch(() => undefined);
              controller.error(e);
            }
          },
          cancel: () => file.close(),
        },
        { highWaterMark: 0 },
      );
      return { state: "open", sig: now, size: st.size, body };
    } finally {
      if (!kept) await file.close();
    }
  }

  async read(path: string, anyEncoding = false): Promise<string> {
    const root = await this.rootReal();
    const full = join(root, ...path.split("/"));
    // The store only asks for listed paths, but check anyway: a path that resolves
    // outside the root, or through a link, is refused.
    const real = await realpath(full);
    if (real !== full || !real.startsWith(root + sep)) throw new Error("path outside the KB");
    return anyEncoding ? decodeText(await readFile(real)) : readFile(real, "utf8");
  }

  async create(path: string, content: string): Promise<void> {
    if (!safeRelative(path)) throw new Error("bad path");
    const root = await this.rootReal();
    const full = join(root, ...path.split("/"));
    await mkdir(dirname(full), { recursive: true });
    // The folder may have been a link to elsewhere: write only if it resolves inside the KB.
    const parent = await realpath(dirname(full));
    if (parent !== root && !parent.startsWith(root + sep)) throw new Error("path outside the KB");
    const file = join(parent, full.slice(dirname(full).length + 1));
    try {
      await writeFile(file, content, { flag: "wx", mode: 0o644 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST" || (await this.read(path).catch(() => null)) !== content) throw e;
    }
  }
}

export { S3Source, type S3Options } from "./s3.js";
