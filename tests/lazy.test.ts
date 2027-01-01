import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saved, serve, session, start, stop, text, until } from "./app-harness";

// What a tab left open across a release sees: the file of the view is gone from the server.
vi.mock("../src/ui/MapView", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

describe("a view that cannot be loaded", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    return stop();
  });

  it("says so with a way to reload, keeps the menu, and other views go on", async () => {
    // React reports the error it caught, twice; it is the point of this test
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    window.addEventListener("error", (e) => e.preventDefault());
    saved({ connections: [{ ...session("alpha"), session: undefined, url: "https://kb.example.org", token: "t" }], activeId: "id-alpha" });
    serve({ login: false });
    await start("#/map");
    await until(() => text().includes("Could not load this view"), "the message");
    expect(document.querySelector(".nav")).not.toBeNull();
    expect([...document.querySelectorAll("button")].some((b) => b.textContent === "Reload")).toBe(true);
    await act(async () => {
      window.location.hash = "#/";
      await new Promise((r) => setTimeout(r, 20));
    });
    await until(() => text().includes("Gardening"), "the home view");
    expect(text()).not.toContain("Could not load this view");
  });
});
