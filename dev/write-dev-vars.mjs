// Write worker/.dev.vars for `wrangler dev`: a demo login and the local demo gateway.
// Demo values only (user "reader", password "demo-password-123"); never used for a deployment.
import { randomBytes, webcrypto } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const password = "demo-password-123";
const iterations = 1000;
const salt = randomBytes(16);
const b64 = (x) => Buffer.from(x).toString("base64url");
const key = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
const hash = ["pbkdf2-sha256", iterations, b64(salt), b64(bits)].join("$");
const lines = [
  'LOGIN_USER="reader"',
  `LOGIN_PASSWORD_HASH="${hash}"`,
  `SESSION_SECRET="${b64(randomBytes(48))}"`,
  `GATEWAY_ORIGIN="${process.env.DEMO_GATEWAY ?? "http://127.0.0.1:8791"}"`,
  'GATEWAY_TOKEN="demo-token-demo-token"',
];
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "worker", ".dev.vars");
writeFileSync(out, lines.join("\n") + "\n", { mode: 0o600 });
console.log("worker/.dev.vars written (demo login only)");
