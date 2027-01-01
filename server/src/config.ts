import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { excludeList } from "./entry.js";
import { isPresetName, PRESET_NAMES, type PresetName } from "./preset.js";
import { FolderSource, S3Source, type Source } from "./source.js";

export interface KbConfig {
  name: string;
  layout: PresetName | "auto";
  source: Source;
  /** Answers from the app's Ask screen may be saved into this KB (off unless asked for). */
  saveAnswers: boolean;
  /** Files and folders that are not served (see entry.ts). */
  exclude: string[];
  /** Pictures and other files that the pages name are served too (on unless switched off). */
  attachments: boolean;
}

export interface Config {
  host: string;
  port: number;
  token: string | null;
  allowedHosts: string[];
  allowedOrigins: string[];
  webDir: string | null;
  refreshSeconds: number;
  /** Behind a reverse proxy: take the client address from X-Forwarded-For. */
  trustProxy: boolean;
  /** Users, roles and their KBs (see users.ts); null = one user from the environment, or none. */
  usersFile: string | null;
  kbs: KbConfig[];
  /** The environment with the config's `env_file:` underneath it (a variable already set wins). */
  env: NodeJS.ProcessEnv;
}

export const DEFAULT_LISTEN = "127.0.0.1:8780";
export const TOKEN_ENV = "READER_TOKEN";

export const USAGE = `Usage:
  reader-gateway [options] <folder> [<folder> ...]   serve Markdown folders (vaults, git checkouts)
  reader-gateway --config reader.yaml [options]      serve the KBs a config file lists
  reader-gateway setup-login --out FILE [--user NAME]   create a single sign-in (see below)
  reader-gateway users COMMAND --file users.yaml       manage several people (see below)

Options:
  --config FILE        YAML config (folders and S3 KBs; see docs/sources.md)
  --listen HOST:PORT   default ${DEFAULT_LISTEN}
  --layout NAME        auto | ${PRESET_NAMES.join(" | ")}
                       (folders only; default auto)
  --exclude NAME       leave out files and folders of this name, or the one at this path in the
                       folder (archive/2019); repeatable. Config file: exclude: [...] per KB
  --web-dir DIR        the built app to serve at / (default: dist next to the gateway, if present)
  --allow-host NAME    accept this Host header too (repeatable), e.g. read.example.org
  --allow-origin URL   allow a browser app on another origin (repeatable)
  --refresh SECONDS    how often to look for changed files (default 60)
  --trust-proxy        behind a reverse proxy: client address from X-Forwarded-For
  --users FILE         people who may sign in, their roles and KBs (needs READER_SESSION_SECRET)
  --save-answers       let the app save Ask answers into the folders given on the command line
                       (config file: save_answers: true per KB). Off by default: the KB stays read-only
  --no-attachments     show pictures and other files only by name (config file: attachments: false per KB)

Access. On loopback only, nothing is needed. Anywhere else, set one or both:
  $${TOKEN_ENV}           a bearer token (16+ characters) for API clients
  READER_PASSWORD_HASH and READER_SESSION_SECRET
                         a sign-in page for people (HTTPS only); setup-login writes
                         both, with a random password, to a file only you can read

Several people (roles: admin = every KB and saving answers; editor = its KBs, may save;
reader = its KBs, read only). The gateway re-reads the file when it changes:
  users add NAME --role reader --kbs a,b --password-out FILE   new user, random password into FILE
  users set NAME [--role ROLE] [--kbs a,b]                      change role or KBs
  users passwd NAME --password-out FILE                        new password (ends their sessions)
  users remove NAME
  users list`;

/** `HOST:PORT`, `[v6]:PORT` or `PORT`. */
export function parseListen(value: string): { host: string; port: number } {
  const m = value.match(/^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/) ?? value.match(/^()()(\d+)$/);
  const port = m ? Number(m[3]) : NaN;
  if (!m || !(port > 0 && port < 65536)) throw new Error(`--listen must look like 127.0.0.1:8780, not ${JSON.stringify(value)}`);
  return { host: m[1] || m[2] || "127.0.0.1", port };
}

/** Secrets are never written in the file: it names the environment variable that holds each one. */
function secretFrom(env: NodeJS.ProcessEnv, raw: Record<string, unknown>, field: string, kb: string): string {
  const name = raw[`${field}_env`];
  if (typeof raw[field] === "string") {
    throw new Error(`KB '${kb}': put ${field} in an environment variable and name it with ${field}_env`);
  }
  if (typeof name !== "string" || !name) throw new Error(`KB '${kb}': ${field}_env is required`);
  const value = env[name];
  if (!value) throw new Error(`KB '${kb}': environment variable ${name} is not set`);
  return value;
}

/**
 * `NAME=value` lines (`#` comments, blank lines, optional `export ` and matching quotes), as
 * docker compose and systemd write them. Errors name the line, never its value.
 */
export function parseEnvFile(text: string, file: string): Record<string, string> {
  const out: Record<string, string> = {};
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith("#")) return;
    const m = t.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (!m) throw new Error(`${file}, line ${i + 1}: expected NAME=value`);
    let value = m[2].trim();
    const q = value[0];
    if ((q === "'" || q === '"') && value.length >= 2 && value.endsWith(q)) value = value.slice(1, -1);
    out[m[1]] = value;
  });
  return out;
}

const KB_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function layoutOf(value: unknown, kb: string): PresetName | "auto" {
  const name = value === undefined ? "auto" : String(value);
  if (name !== "auto" && !isPresetName(name)) throw new Error(`KB '${kb}': unknown layout ${JSON.stringify(name)}`);
  return name as PresetName | "auto";
}

export function kbsFromConfig(doc: unknown, env: NodeJS.ProcessEnv, baseDir: string): KbConfig[] {
  const kbs = (doc as { kbs?: unknown })?.kbs;
  if (!kbs || typeof kbs !== "object" || Array.isArray(kbs)) throw new Error("the config needs a `kbs:` mapping");
  return Object.entries(kbs as Record<string, Record<string, unknown>>).map(([name, raw]) => {
    if (!KB_NAME.test(name)) throw new Error(`KB name ${JSON.stringify(name)}: use letters, digits, '.', '_' or '-'`);
    if (!raw || typeof raw !== "object") throw new Error(`KB '${name}': expected a mapping`);
    const layout = layoutOf(raw.layout, name);
    if (raw.save_answers !== undefined && typeof raw.save_answers !== "boolean") {
      throw new Error(`KB '${name}': save_answers must be true or false`);
    }
    const saveAnswers = raw.save_answers === true;
    if (raw.attachments !== undefined && typeof raw.attachments !== "boolean") {
      throw new Error(`KB '${name}': attachments must be true or false`);
    }
    const attachments = raw.attachments !== false;
    let exclude: string[];
    try {
      exclude = excludeList(raw.exclude);
    } catch (e) {
      throw new Error(`KB '${name}': ${(e as Error).message}`);
    }
    if (typeof raw.folder === "string") {
      return { name, layout, saveAnswers, exclude, attachments, source: new FolderSource(resolve(baseDir, raw.folder)) };
    }
    const s3 = raw.s3 as Record<string, unknown> | undefined;
    if (s3 && typeof s3 === "object") {
      for (const field of ["endpoint", "bucket"]) {
        if (typeof s3[field] !== "string" || !s3[field]) throw new Error(`KB '${name}': s3.${field} is required`);
      }
      return {
        name,
        layout,
        saveAnswers,
        exclude,
        attachments,
        source: new S3Source({
          endpoint: String(s3.endpoint),
          bucket: String(s3.bucket),
          region: typeof s3.region === "string" ? s3.region : undefined,
          prefix: typeof s3.prefix === "string" ? s3.prefix : "",
          accessKeyId: secretFrom(env, s3, "access_key", name),
          secretAccessKey: secretFrom(env, s3, "secret_key", name),
        }),
      };
    }
    throw new Error(`KB '${name}': give either folder: or s3:`);
  });
}

export function parseArgs(argv: string[], env: NodeJS.ProcessEnv, defaultWebDir: string | null): Config {
  const many: Record<string, string[]> = { "--allow-host": [], "--allow-origin": [], "--exclude": [] };
  const one: Record<string, string> = {};
  const folders: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") throw new HelpRequested();
    if (arg === "--trust-proxy" || arg === "--save-answers" || arg === "--no-attachments") {
      one[arg] = "1";
      continue;
    }
    if (arg in many || ["--config", "--listen", "--layout", "--web-dir", "--refresh", "--users"].includes(arg)) {
      const value = argv[++i];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      if (arg in many) many[arg].push(value);
      else one[arg] = value;
    } else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}`);
    else folders.push(arg);
  }

  let doc: Record<string, unknown> = {};
  let kbs: KbConfig[] = [];
  const configDir = one["--config"] ? resolve(one["--config"], "..") : process.cwd();
  if (one["--config"]) {
    const file = resolve(one["--config"]);
    doc = (parseYaml(readFileSync(file, "utf8")) ?? {}) as Record<string, unknown>;
    // Secrets for a generated config (agent2kb's Docker stack writes both files): read
    // before the KBs, whose keys it holds. Relative to the config file.
    if (doc.env_file !== undefined) {
      if (typeof doc.env_file !== "string" || !doc.env_file) throw new Error("env_file must be a file name");
      const envFile = resolve(configDir, doc.env_file);
      env = { ...parseEnvFile(readFileSync(envFile, "utf8"), envFile), ...env };
    }
    kbs = kbsFromConfig(doc, env, resolve(file, ".."));
  }
  const layout = layoutOf(one["--layout"], "(command line)");
  for (const folder of folders) {
    const name = basename(resolve(folder)).replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[^A-Za-z0-9]+/, "") || "notes";
    kbs.push({ name, layout, saveAnswers: one["--save-answers"] === "1", exclude: excludeList(many["--exclude"]), attachments: one["--no-attachments"] !== "1", source: new FolderSource(resolve(folder)) });
  }
  if (!kbs.length) throw new Error("nothing to serve: give a folder, or --config with a kbs: list");
  const names = new Set<string>();
  for (const kb of kbs) {
    if (names.has(kb.name)) throw new Error(`two KBs are called '${kb.name}'`);
    names.add(kb.name);
  }

  const list = (key: string) => (Array.isArray(doc[key]) ? (doc[key] as unknown[]).map(String) : []);
  const { host, port } = parseListen(one["--listen"] ?? (typeof doc.listen === "string" ? doc.listen : DEFAULT_LISTEN));
  const refresh = Number(one["--refresh"] ?? doc.refresh_seconds ?? 60);
  const webDir = one["--web-dir"] ?? (typeof doc.web_dir === "string" ? doc.web_dir : defaultWebDir);
  return {
    host,
    port,
    token: env[TOKEN_ENV] || null,
    allowedHosts: [...list("allow_hosts"), ...many["--allow-host"]],
    allowedOrigins: [...list("allow_origins"), ...many["--allow-origin"]],
    webDir: webDir ? resolve(webDir) : null,
    refreshSeconds: Number.isFinite(refresh) && refresh >= 0 ? refresh : 60,
    trustProxy: one["--trust-proxy"] === "1" || doc.trust_proxy === true,
    // In the config file, relative to the config file.
    usersFile: one["--users"] ? resolve(one["--users"]) : typeof doc.users_file === "string" ? resolve(configDir, doc.users_file) : null,
    kbs,
    env,
  };
}

export class HelpRequested extends Error {}
