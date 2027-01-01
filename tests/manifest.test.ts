import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as { id?: string; start_url: string };

/** The identity a browser gives an installed app: `id` against the start URL's origin, or the start URL. */
function identity(app: string): string {
  const start = new URL(manifest.start_url, new URL("manifest.webmanifest", app));
  return manifest.id === undefined ? start.href : new URL(manifest.id, start.origin).href;
}

describe("the web app manifest", () => {
  it("two copies in folders of one site are two apps", () => {
    expect(identity("https://host.example.org/reader/")).toBe("https://host.example.org/reader/");
    expect(identity("https://host.example.org/other/")).toBe("https://host.example.org/other/");
    expect(identity("https://host.example.org/")).toBe("https://host.example.org/");
  });
});
