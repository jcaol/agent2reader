import { describe, expect, it } from "vitest";
import { reconcile } from "../src/lib/connections";
import type { Connection } from "../src/lib/types";

const session = (kb: string): Connection => ({ id: `id-${kb}`, label: kb, url: "", token: "", kb, session: true });
let n = 0;
const newId = () => `new-${++n}`;

describe("connections of a signed-in person", () => {
  it("keeps a KB the server cannot read right now, under the same id", () => {
    const held = [session("alpha"), session("beta")];
    const { connections, gone } = reconcile(held, [{ name: "alpha", available: false }, { name: "beta" }], newId);
    expect(gone).toEqual([]);
    expect(connections).toEqual(held);
  });

  it("drops a KB only when it is absent from the full list", () => {
    const { connections, gone } = reconcile([session("alpha"), session("beta")], [{ name: "beta", available: true }], newId);
    expect(gone.map((c) => c.id)).toEqual(["id-alpha"]);
    expect(connections.map((c) => c.id)).toEqual(["id-beta"]);
  });

  it("never touches a gateway added by hand", () => {
    const own: Connection = { id: "own", label: "mine", url: "https://kb.example.org", token: "t", kb: "alpha" };
    const { connections, gone } = reconcile([own], [{ name: "alpha" }], newId);
    expect(gone).toEqual([]);
    expect(connections[0]).toBe(own);
    expect(connections[1]).toMatchObject({ kb: "alpha", session: true, url: "" });
  });

  it("adds new KBs, the readable ones first", () => {
    const { connections } = reconcile([], [{ name: "alpha", available: false }, { name: "beta" }], newId);
    expect(connections.map((c) => c.kb)).toEqual(["beta", "alpha"]);
  });
});
