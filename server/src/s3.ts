import { typeOf } from "../../src/lib/attachments";
import { MARKDOWN_EXT } from "../../src/lib/links";
import { AwsClient } from "aws4fetch";
import { type Entry, type Source, safeRelative, Unconfirmed } from "./entry.js";
import type { Opened } from "./files.js";
import { isTimeout } from "./reason.js";

export interface S3Options {
  /** e.g. `https://s3.example.org` (path-style addressing is used). */
  endpoint: string;
  region?: string;
  bucket: string;
  /** The KB's prefix in the bucket, e.g. `notes/`; empty for the whole bucket. */
  prefix?: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** The longest one request may take, body included (default REQUEST_TIMEOUT_MS). */
  timeoutMs?: number;
}

/** A page is at most 4 MB and a listing page about 1 MB: slower than this is not working. */
export const REQUEST_TIMEOUT_MS = 30_000;
/** Tries after the first, for a dropped connection, a 429 or a 5xx. */
export const RETRIES = 2;
/** Asking whether a file arrived, after a write that already took its whole time. */
const CHECK_TIMEOUT_MS = 5_000;

function timeout(): Error {
  const e = new Error("storage did not answer in time");
  e.name = "TimeoutError";
  return e;
}

interface Answer {
  status: number;
  ok: boolean;
  /** The body of a good answer to a GET; that of a refusal may echo the request and is not read. */
  text: string;
}

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescapeXml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return XML_ENTITIES[code.toLowerCase()] ?? whole;
  });
}

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? unescapeXml(m[1]) : "";
};

/**
 * A storage that sends us elsewhere is an error: the other place could be one only this server can reach,
 * and what lies there would be served as a file or page of the KB. Nothing is lost by it: a signature
 * holds for one address only.
 */
const NO_REDIRECT = { redirect: "manual" } as const;

/**
 * Any S3-compatible storage (AWS, R2, MinIO, SeaweedFS, ...), read with a key that
 * should be read-only. Signed with SigV4; no SDK, so the same code can later run in a
 * Cloudflare Worker.
 */
export class S3Source implements Source {
  private readonly client: AwsClient;
  private readonly base: string;
  private readonly prefix: string;
  private others: string[] = [];

  constructor(private readonly opts: S3Options) {
    this.client = new AwsClient({
      accessKeyId: opts.accessKeyId,
      secretAccessKey: opts.secretAccessKey,
      region: opts.region || "us-east-1",
      service: "s3",
      retries: 0, // only signs here; see once() and send()
    });
    this.base = `${opts.endpoint.replace(/\/+$/, "")}/${encodeURIComponent(opts.bucket)}`;
    const prefix = opts.prefix ?? "";
    this.prefix = prefix && !prefix.endsWith("/") ? `${prefix}/` : prefix;
  }

  describe(): string {
    return `s3 ${this.opts.endpoint}/${this.opts.bucket}/${this.prefix}`;
  }

  /**
   * One request, body included, within the time limit.
   *
   * The caller is let go by our own timer; the signal only frees the connection. A signal alone
   * is not enough: AwsClient.fetch puts it in a Request that fetch() copies, and in Node the
   * abort does not reach the copy once the first one is garbage collected, so a storage that
   * never answered was waited for until fetch's own 300 s. Hence also sign() and fetch() here.
   */
  private async once(url: string, init: RequestInit, limitMs = this.opts.timeoutMs ?? REQUEST_TIMEOUT_MS): Promise<Answer> {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const e = timeout();
        reject(e);
        stop.abort(e);
      }, limitMs);
    });
    const answer = async (): Promise<Answer> => {
      const res = await fetch(await this.client.sign(url, init), { ...NO_REDIRECT, signal: stop.signal });
      if (res.ok && init.method === "GET") return { status: res.status, ok: true, text: await res.text() };
      await res.body?.cancel();
      return { status: res.status, ok: res.ok, text: "" };
    };
    try {
      return await Promise.race([answer(), late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** A request, tried again a little later when that may help. */
  private async send(url: string, init: RequestInit): Promise<Answer & { retried: boolean }> {
    for (let attempt = 0; ; attempt++) {
      const last = attempt >= RETRIES;
      try {
        const res = await this.once(url, init);
        if (last || (res.status < 500 && res.status !== 429)) return { ...res, retried: attempt > 0 };
      } catch (e) {
        // A storage that did not answer in time gets no second and third wait.
        if (last || isTimeout(e)) throw e;
      }
      await new Promise((done) => setTimeout(done, 200 * 2 ** attempt * (0.5 + Math.random() / 2)));
    }
  }

  private async getText(url: string): Promise<string> {
    const res = await this.send(url, { method: "GET" });
    if (!res.ok) throw new Error(`storage answered ${res.status}`);
    return res.text;
  }

  private async listRaw(delimiter: boolean): Promise<{ keys: Entry[]; folders: string[] }> {
    const keys: Entry[] = [];
    const folders: string[] = [];
    let token = "";
    do {
      const q = new URLSearchParams({ "list-type": "2", prefix: this.prefix, "max-keys": "1000" });
      if (delimiter) q.set("delimiter", "/");
      if (token) q.set("continuation-token", token);
      const xml = await this.getText(`${this.base}?${q}`);
      // A 200 that is not a listing (a proxy's challenge or error page, a cut-off body) must
      // fail, not read as "no files": that would drop every page of the KB.
      if (!/<ListBucketResult[\s>]/.test(xml) || !/<\/ListBucketResult>\s*$/.test(xml)) throw new Error("storage gave something other than a listing");
      for (const block of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) ?? []) {
        const key = tag(block, "Key");
        if (!key.startsWith(this.prefix)) continue;
        const size = Number(tag(block, "Size")) || 0;
        const modified = tag(block, "LastModified") || null;
        const etag = tag(block, "ETag").replace(/"/g, "");
        keys.push({ path: key.slice(this.prefix.length), sig: etag || `${size}-${modified}`, size, modified });
      }
      for (const block of xml.match(/<CommonPrefixes>[\s\S]*?<\/CommonPrefixes>/g) ?? []) {
        folders.push(tag(block, "Prefix").slice(this.prefix.length));
      }
      token = tag(xml, "IsTruncated") === "true" ? tag(xml, "NextContinuationToken") : "";
      if (tag(xml, "IsTruncated") === "true" && !token) throw new Error("storage cut the listing short");
    } while (token);
    return { keys, folders };
  }

  async topLevel(): Promise<string[]> {
    const { keys, folders } = await this.listRaw(true);
    return [...folders, ...keys.map((k) => k.path)];
  }

  async list(): Promise<Entry[]> {
    const { keys } = await this.listRaw(false);
    this.others = keys.map((k) => k.path).filter((path) => typeOf(path));
    return keys.filter((k) => MARKDOWN_EXT.test(k.path));
  }

  attachments(): string[] {
    return this.others;
  }

  /**
   * Asked once: a browser that got no picture asks again. The time limit is for the answer to
   * begin; how long the rest may stall is for whoever reads it (sendFile).
   */
  async open(path: string, sig: string | undefined, max: number): Promise<Opened> {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const e = timeout();
        reject(e);
        stop.abort(e);
      }, this.opts.timeoutMs ?? REQUEST_TIMEOUT_MS);
    });
    // `no-store`: Cloudflare keeps what a Worker fetches when the address looks like a picture, for everybody.
    const ask = async () =>
      fetch(await this.client.sign(this.urlOf(path), { method: "GET", headers: sig ? { "if-none-match": `"${sig}"` } : {} }), { ...NO_REDIRECT, signal: stop.signal, cache: "no-store" });
    let res: Response;
    try {
      res = await Promise.race([ask(), late]);
    } finally {
      clearTimeout(timer);
    }
    const size = res.headers.has("content-encoding") ? NaN : Number(res.headers.get("content-length") ?? NaN);
    if (res.ok && res.body && !(size > max)) {
      const etag = (res.headers.get("etag") ?? "").replace(/^W\/|"/g, "");
      return { state: "open", sig: etag, size: Number.isFinite(size) ? size : null, body: res.body as ReadableStream<Uint8Array> };
    }
    await res.body?.cancel();
    if (res.ok) return { state: "large" };
    if (res.status === 304 && sig) return { state: "unchanged" };
    if (res.status === 404) return { state: "missing" };
    throw new Error(`storage answered ${res.status}`);
  }

  private urlOf(path: string): string {
    return `${this.base}/${(this.prefix + path).split("/").map(encodeURIComponent).join("/")}`;
  }

  async read(path: string): Promise<string> {
    return this.getText(this.urlOf(path));
  }

  async create(path: string, content: string): Promise<void> {
    if (!safeRelative(path)) throw new Error("bad path");
    const url = this.urlOf(path);
    let res: Awaited<ReturnType<typeof this.send>>;
    try {
      res = await this.send(url, {
        method: "PUT",
        // Never replace a file (storage that ignores this still gets a unique, timestamped name).
        headers: { "content-type": "text/markdown; charset=utf-8", "if-none-match": "*" },
        body: content,
      });
    } catch (e) {
      // No answer, but the file may be there.
      const found = await this.lookFor(url, content);
      if (found === "same") return;
      // Anything else settles it, except after a time-out: the storage may still be at it.
      if (found === "unknown" || isTimeout(e)) throw new Unconfirmed();
      throw e;
    }
    if (res.ok) return;
    // "Exists already" after a try whose answer was lost: that try wrote it.
    if (res.status === 412 && res.retried) return;
    // Or an earlier save did, or the storage failed after it had the file.
    if (res.status === 412 || res.status >= 500) {
      const found = await this.lookFor(url, content);
      if (found === "same") return;
      if (found === "unknown") throw new Unconfirmed();
    }
    throw new Error(`storage answered ${res.status}`);
  }

  /** What is at `url`: this very content, something else, nothing, or no telling. */
  private async lookFor(url: string, content: string): Promise<"same" | "other" | "none" | "unknown"> {
    try {
      const res = await this.once(url, { method: "GET" }, Math.min(CHECK_TIMEOUT_MS, this.opts.timeoutMs ?? CHECK_TIMEOUT_MS));
      if (res.ok) return res.text === content ? "same" : "other";
      return res.status === 404 ? "none" : "unknown";
    } catch {
      return "unknown";
    }
  }
}
