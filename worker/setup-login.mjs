// Create the login for the deployed Worker and store it as Worker secrets.
//
//   worker/cf-env.sh node worker/setup-login.mjs [--user NAME] [--out FILE] [--iterations N] [--dry-run]
//
// A random password is generated (or read from $AGENT2READER_PASSWORD). Only its PBKDF2 hash
// goes to Cloudflare. The user name and password are written to FILE (by default
// ~/.secrets/agent2reader-login.txt) with mode 600 and are never printed. Running it again
// replaces the password and signs every device out.
import { spawnSync } from "node:child_process";
import { randomBytes, webcrypto } from "node:crypto";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
// The app was called kb-reader once. Its variable is still read, and a login file of that name goes
// on being the one written: whatever reads it there would otherwise keep a password that is gone.
const earlier = { password: process.env.KB_READER_PASSWORD, file: join(homedir(), ".secrets", "kb-reader-login.txt") };
const file = join(homedir(), ".secrets", "agent2reader-login.txt");

const user = opt("user", "reader");
const out = opt("out", !existsSync(file) && existsSync(earlier.file) ? earlier.file : file);
const iterations = Number(opt("iterations", "100000"));
const dryRun = args.includes("--dry-run");
// The Workers runtime refuses more, so a hash made with more could never be checked there.
const MAX_ITERATIONS = 100_000;
if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) {
  console.error(`--iterations must be a whole number from 1 to ${MAX_ITERATIONS}: Cloudflare Workers cannot check a hash with more`);
  process.exit(2);
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");
// 24 characters from a 57-letter alphabet without look-alikes: about 140 bits. Rate limits are a courtesy next to that.
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const password =
  process.env.AGENT2READER_PASSWORD ??
  earlier.password ??
  Array.from(randomBytes(24), (b) => alphabet[b % alphabet.length]).join("");

const salt = randomBytes(16);
const key = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
const secrets = {
  LOGIN_USER: user,
  LOGIN_PASSWORD_HASH: `pbkdf2-sha256$${iterations}$${b64url(salt)}$${b64url(bits)}`,
  SESSION_SECRET: b64url(randomBytes(48)),
};

writeFileSync(out, `# agent2reader login (created ${new Date().toISOString()})\nuser: ${user}\npassword: ${password}\n`, { mode: 0o600 });
chmodSync(out, 0o600);

if (dryRun) {
  console.log(`dry run: login written to ${out}; no secrets uploaded`);
  process.exit(0);
}
const here = dirname(fileURLToPath(import.meta.url));
const res = spawnSync("npx", ["wrangler", "secret", "bulk", "--config", join(here, "wrangler.jsonc")], {
  input: JSON.stringify(secrets),
  stdio: ["pipe", "ignore", "inherit"], // wrangler's own output is dropped: it is not needed, and never a place for secrets
});
if (res.status !== 0) {
  console.error("uploading the login secrets failed");
  process.exit(1);
}
console.log(`login for user "${user}" uploaded; the password is in ${out} (mode 600)`);
