// A tiny S3 stand-in for local tests of the cloud Worker: ListObjectsV2, GET and PUT
// (If-None-Match: *) over folders on disk. Signatures are not checked. Never expose it.
// Usage: node dev/fake-s3.mjs PORT BUCKET_ROOT     (bucket "kb", KB prefixes = sub-folders)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, relative, sep } from "node:path";

const [port, root] = [Number(process.argv[2] ?? 9900), process.argv[3]];
if (!root) throw new Error("usage: fake-s3.mjs PORT ROOT");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

createServer((req, res) => {
  const url = new URL(req.url, "http://s3.local");
  const [, bucket, ...rest] = url.pathname.split("/").map(decodeURIComponent);
  if (bucket !== "kb") return res.writeHead(404).end();
  const key = rest.join("/");
  if (req.method === "GET" && !key && url.searchParams.get("list-type") === "2") {
    const prefix = url.searchParams.get("prefix") ?? "";
    const delim = url.searchParams.get("delimiter");
    const keys = walk(root).map((f) => relative(root, f).split(sep).join("/")).filter((k) => k.startsWith(prefix)).sort();
    const folders = new Set();
    const items = [];
    for (const k of keys) {
      const restKey = k.slice(prefix.length);
      if (delim && restKey.includes("/")) folders.add(prefix + restKey.split("/")[0] + "/");
      else items.push(k);
    }
    const body = items.map((k) => {
      const st = statSync(join(root, k));
      const etag = createHash("md5").update(readFileSync(join(root, k))).digest("hex");
      return `<Contents><Key>${esc(k)}</Key><LastModified>${st.mtime.toISOString()}</LastModified><ETag>"${etag}"</ETag><Size>${st.size}</Size></Contents>`;
    }).join("") + [...folders].map((f) => `<CommonPrefixes><Prefix>${esc(f)}</Prefix></CommonPrefixes>`).join("");
    res.writeHead(200, { "content-type": "application/xml" });
    return res.end(`<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${body}</ListBucketResult>`);
  }
  const file = join(root, ...key.split("/"));
  if (!file.startsWith(root + sep)) return res.writeHead(400).end();
  if (req.method === "GET") {
    if (!existsSync(file)) return res.writeHead(404).end();
    const body = readFileSync(file);
    const etag = `"${createHash("md5").update(body).digest("hex")}"`;
    if (req.headers["if-none-match"] === etag) return res.writeHead(304, { etag }).end();
    // As a bucket may have it: what a type says there is not believed.
    return res.writeHead(200, { etag, "content-length": body.length, "content-type": "text/html" }).end(body);
  }
  if (req.method === "PUT") {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      if (req.headers["if-none-match"] === "*" && existsSync(file)) return res.writeHead(412).end();
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(chunks));
      res.writeHead(200).end();
    });
    return;
  }
  res.writeHead(405).end();
}).listen(port, "127.0.0.1", () => console.error(`fake-s3 on ${port}`));
