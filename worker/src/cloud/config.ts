import { excludeList } from "../../../server/src/entry";
import { isPresetName, type PresetName } from "../../../server/src/preset";

/**
 * The KBs this Worker serves, from the READER_KBS secret (JSON; it holds the storage keys,
 * so it is a secret, never a var):
 *
 *   { "notes": { "layout": "agent2kb", "save_answers": true,
 *                "s3": { "endpoint": "https://s3.example.org", "bucket": "kb", "prefix": "notes/",
 *                        "region": "us-east-1", "access_key": "...", "secret_key": "..." } } }
 *
 * `exclude` (optional) lists files and folders to leave out, as in the gateway's configuration.
 * `attachments: false` (optional) shows pictures and other files only by name.
 * `layout` may be "auto" (the default): detected from the KB's top-level folders.
 */
export interface KbConfig {
  name: string;
  layout: PresetName | "auto";
  saveAnswers: boolean;
  exclude?: string[];
  /** False: pictures and other files are shown only by name. */
  attachments?: false;
  s3: { endpoint: string; bucket: string; prefix: string; region?: string; accessKeyId: string; secretAccessKey: string };
}

const KB_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Parsed and checked. Errors name the KB and the field, never a value. */
export function parseKbs(raw: string | undefined): Map<string, KbConfig> {
  if (!raw) throw new Error("READER_KBS is not set");
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    throw new Error("READER_KBS is not valid JSON");
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error("READER_KBS must be an object of KBs");
  const out = new Map<string, KbConfig>();
  for (const [name, value] of Object.entries(doc as Record<string, unknown>)) {
    if (!KB_NAME.test(name)) throw new Error(`READER_KBS: bad KB name ${JSON.stringify(name.slice(0, 64))}`);
    const kb = (value ?? {}) as Record<string, unknown>;
    const s3 = (kb.s3 ?? {}) as Record<string, unknown>;
    const str = (key: string, required = true) => {
      const v = s3[key];
      if (typeof v === "string" && v) return v;
      if (required) throw new Error(`READER_KBS: '${name}': s3.${key} is missing`);
      return "";
    };
    const layout = typeof kb.layout === "string" ? kb.layout : "auto";
    if (layout !== "auto" && !isPresetName(layout)) throw new Error(`READER_KBS: '${name}': unknown layout`);
    const endpoint = str("endpoint");
    // http only for a storage stand-in on this machine (local development).
    if (!/^https:\/\//.test(endpoint) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(endpoint)) {
      throw new Error(`READER_KBS: '${name}': s3.endpoint must be https://`);
    }
    if (kb.attachments !== undefined && typeof kb.attachments !== "boolean") throw new Error(`READER_KBS: '${name}': attachments must be true or false`);
    let exclude: string[];
    try {
      exclude = excludeList(kb.exclude);
    } catch (e) {
      throw new Error(`READER_KBS: '${name}': ${(e as Error).message}`);
    }
    out.set(name, {
      name,
      layout: layout as PresetName | "auto",
      saveAnswers: kb.save_answers === true,
      ...(exclude.length ? { exclude } : {}),
      ...(kb.attachments === false ? { attachments: false as const } : {}),
      s3: {
        endpoint,
        bucket: str("bucket"),
        prefix: str("prefix", false),
        region: str("region", false) || undefined,
        accessKeyId: str("access_key"),
        secretAccessKey: str("secret_key"),
      },
    });
  }
  return out;
}

let cached: { raw: string; kbs: Map<string, KbConfig> } | null = null;

/** Parsed once per isolate (the secret only changes with a new deployment). */
export function kbsOf(raw: string | undefined): Map<string, KbConfig> {
  if (cached && cached.raw === raw) return cached.kbs;
  const kbs = parseKbs(raw);
  cached = { raw: raw!, kbs };
  return kbs;
}
