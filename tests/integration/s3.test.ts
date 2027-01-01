// @vitest-environment node
//
// Integration tests against a real, throwaway S3-compatible server. Skipped unless
// READER_IT_S3_ENDPOINT is set. Never point this at a server holding real data: it creates
// a bucket named `readerit-<random>` and writes into it.
//
// Two identities: a writer that sets the bucket up, and a reader that may only list and
// read, as agent2kb's `<kb>-reader` key. Example with a throwaway SeaweedFS:
//
//   echo '{"identities":[
//     {"name":"admin","credentials":[{"accessKey":"ITADMINKEY","secretKey":"ITADMINSECRET123"}],
//      "actions":["Admin","Read","Write","List"]},
//     {"name":"reader","credentials":[{"accessKey":"ITREADKEY","secretKey":"ITREADSECRET1234"}],
//      "actions":["Read","List"]}]}' > /tmp/s3.json
//   weed server -dir=/tmp/weed-it -ip=127.0.0.1 -master.port=19333 -volume.port=18080 \
//     -volume.max=100 -filer -filer.port=18888 -s3 -s3.port=18333 -s3.config=/tmp/s3.json &
//   READER_IT_S3_ENDPOINT=http://127.0.0.1:18333 \
//     READER_IT_ADMIN_KEY=ITADMINKEY READER_IT_ADMIN_SECRET=ITADMINSECRET123 \
//     READER_IT_READ_KEY=ITREADKEY READER_IT_READ_SECRET=ITREADSECRET1234 \
//     npx vitest run tests/integration
//
// Optional: READER_IT_REGION.
import { randomBytes } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { beforeAll, describe, expect, it } from "vitest";
import { kbsFromConfig } from "../../server/src/config";
import { S3Source } from "../../server/src/source";
import { PageStore } from "../../server/src/store";

const env = process.env;
const ENDPOINT = (env.READER_IT_S3_ENDPOINT ?? "").replace(/\/+$/, "");
const REGION = env.READER_IT_REGION || "us-east-1";
const BUCKET = `readerit-${randomBytes(5).toString("hex")}`;
const BIG = 1005; // more than one listing page (1000 keys)

const admin = () =>
  new AwsClient({ accessKeyId: env.READER_IT_ADMIN_KEY ?? "", secretAccessKey: env.READER_IT_ADMIN_SECRET ?? "", region: REGION, service: "s3" });

const keyUrl = (key: string) => `${ENDPOINT}/${BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`;

async function put(key: string, body: string): Promise<void> {
  const res = await admin().fetch(keyUrl(key), { method: "PUT", body });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`seeding ${key}: storage answered ${res.status}`);
}

const page = (title: string, body: string) => `---\ntitle: ${title}\ntags: [alpha]\n---\n# ${title}\n\n${body}\n`;

const reader = (prefix: string, over: Partial<{ accessKeyId: string; secretAccessKey: string }> = {}) =>
  new S3Source({
    endpoint: ENDPOINT,
    region: env.READER_IT_REGION,
    bucket: BUCKET,
    prefix,
    accessKeyId: env.READER_IT_READ_KEY ?? "",
    secretAccessKey: env.READER_IT_READ_SECRET ?? "",
    ...over,
  });

// A name that needs URL encoding in the signed path and XML escaping in the listing
const ODD = "wiki/Ünïcode notes & more (draft).md";

describe.skipIf(!ENDPOINT)("S3 integration", () => {
  beforeAll(async () => {
    const res = await admin().fetch(`${ENDPOINT}/${BUCKET}`, { method: "PUT" });
    await res.body?.cancel();
    if (!res.ok) throw new Error(`creating the bucket: storage answered ${res.status}`);
    await put("notes/wiki/alpha.md", page("Alpha", "Links to [[beta]]."));
    await put("notes/wiki/beta.md", page("Beta", "Back to [[alpha]]."));
    await put(`notes/${ODD}`, page("Unicode", "Odd name."));
    await put("notes/raw/2026-01-15-alpha-5a1c7e20.md", "---\ntitle: Alpha source\n---\nsource text\n");
    await put("notes/wiki/image.png", "not markdown");
    // A sibling prefix that starts with the same letters: never part of `notes`
    await put("notes-other/wiki/zeta.md", page("Zeta", "other KB"));
    const keys = Array.from({ length: BIG }, (_, i) => `big/wiki/page-${String(i).padStart(4, "0")}.md`);
    for (let i = 0; i < keys.length; i += 50) {
      await Promise.all(keys.slice(i, i + 50).map((k) => put(k, page(k, "x"))));
    }
  }, 180_000);

  it("lists only Markdown under the prefix, with signatures", async () => {
    const listed = await reader("notes").list();
    expect(listed.map((e) => e.path).sort()).toEqual(
      ["raw/2026-01-15-alpha-5a1c7e20.md", "wiki/alpha.md", "wiki/beta.md", ODD].sort(),
    );
    for (const e of listed) {
      expect(e.sig).toBeTruthy();
      expect(e.size).toBeGreaterThan(0);
      expect(e.modified).toBeTruthy();
    }
  });

  it("lists the top level with folders", async () => {
    expect((await reader("notes/").topLevel()).sort()).toEqual(["raw/", "wiki/"]);
  });

  it("reads a key that needs encoding", async () => {
    expect(await reader("notes").read(ODD)).toContain("# Unicode");
  });

  it("follows continuation tokens past one listing page", async () => {
    const listed = await reader("big").list();
    expect(listed).toHaveLength(BIG);
    expect(new Set(listed.map((e) => e.path)).size).toBe(BIG);
  });

  it("a read-only key cannot write", async () => {
    await expect(reader("notes").create("outputs/x.md", "nope")).rejects.toThrow(/storage answered 403/);
  });

  it("a wrong secret fails by status only", async () => {
    const wrong = "definitely-not-the-secret";
    const err = await reader("notes", { secretAccessKey: wrong }).list().then(
      () => null,
      (e: Error) => e,
    );
    expect(err?.message).toMatch(/storage answered 403/);
    expect(err?.message).not.toContain(wrong);
  });

  it("a missing key is a 404", async () => {
    await expect(reader("notes").read("wiki/missing.md")).rejects.toThrow("storage answered 404");
  });

  it("the writer can create a page", async () => {
    const writer = reader("notes", { accessKeyId: env.READER_IT_ADMIN_KEY ?? "", secretAccessKey: env.READER_IT_ADMIN_SECRET ?? "" });
    await writer.create("outputs/20260101-000000-a-question-0000aaaa.md", page("Answer", "saved"));
    expect(await writer.read("outputs/20260101-000000-a-question-0000aaaa.md")).toContain("saved");
  });

  it("a KB configured from YAML loads its pages through the store", async () => {
    const [kb] = kbsFromConfig(
      {
        kbs: {
          notes: {
            s3: { endpoint: ENDPOINT, bucket: BUCKET, prefix: "notes/", region: env.READER_IT_REGION, access_key_env: "IT_KEY", secret_key_env: "IT_SECRET" },
          },
        },
      },
      { IT_KEY: env.READER_IT_READ_KEY, IT_SECRET: env.READER_IT_READ_SECRET },
      "/",
    );
    const store = new PageStore({ name: kb.name, source: kb.source, preset: kb.layout, refreshSeconds: 60 });
    expect(await store.refresh(true)).toBe(true);
    expect(store.presetName).toBe("agent2kb");
    const titles = [...store.all()].map((p) => p.entry.title).sort();
    expect(titles).toEqual(expect.arrayContaining(["Alpha", "Beta", "Unicode"]));
    expect(titles).not.toContain("Zeta");
    expect(store.catalog().body).toContain("Alpha");
    // Nothing changed since: one listing, no reads
    expect(await store.refresh(true)).toBe(false);
  });
});
