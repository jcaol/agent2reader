import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noteRows, restorePlace, savedRows, trackPlace } from "../src/lib/place";

const setHash = (hash: string) => history.replaceState(null, "", hash);

describe("place across a reload", () => {
  beforeEach(() => {
    sessionStorage.clear();
    setHash("#/p/wiki%2Falpha.md");
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks(); // spying twice on the same method keeps the first spy's calls
  });

  it("remembers the rows of a list only for the same view", () => {
    setHash("#/?tab=concepts");
    noteRows(270);
    expect(savedRows()).toBe(270);
    setHash("#/?tab=articles");
    expect(savedRows()).toBeUndefined();
  });

  it("saves the scroll position of the current view and keeps its rows", () => {
    setHash("#/?tab=concepts");
    noteRows(180);
    const stop = trackPlace();
    Object.defineProperty(window, "scrollY", { value: 900, configurable: true });
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersToNextFrame();
    stop();
    expect(JSON.parse(sessionStorage.getItem("agent2reader.place")!)).toEqual({ hash: "#/?tab=concepts", y: 900, rows: 180 });
  });

  it("restores once the page is tall enough, and only for the same view", () => {
    sessionStorage.setItem("agent2reader.place", JSON.stringify({ hash: "#/p/wiki%2Falpha.md", y: 1200 }));
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    let height = 0;
    Object.defineProperty(document.documentElement, "scrollHeight", { get: () => height, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    expect(restorePlace()).toBe(true);
    vi.advanceTimersToNextFrame();
    expect(scrollTo).not.toHaveBeenCalled(); // content not drawn yet
    height = 2500;
    vi.advanceTimersToNextFrame();
    expect(scrollTo).toHaveBeenCalledWith(0, 1200);

    setHash("#/search");
    expect(restorePlace()).toBe(false);
  });

  it("waits until the view is ready, however tall it already is", () => {
    sessionStorage.setItem("agent2reader.place", JSON.stringify({ hash: "#/p/wiki%2Falpha.md", y: 1200 }));
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    Object.defineProperty(document.documentElement, "scrollHeight", { get: () => 5000, configurable: true });
    let ready = false;
    restorePlace(() => ready);
    vi.advanceTimersToNextFrame();
    expect(scrollTo).not.toHaveBeenCalled();
    ready = true;
    vi.advanceTimersToNextFrame();
    expect(scrollTo).toHaveBeenCalledWith(0, 1200);
  });

  it("a scroll by the reader wins over the restore", () => {
    sessionStorage.setItem("agent2reader.place", JSON.stringify({ hash: "#/p/wiki%2Falpha.md", y: 1200 }));
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    Object.defineProperty(document.documentElement, "scrollHeight", { get: () => 0, configurable: true });
    restorePlace();
    window.dispatchEvent(new Event("wheel"));
    vi.advanceTimersToNextFrame();
    Object.defineProperty(document.documentElement, "scrollHeight", { get: () => 5000, configurable: true });
    vi.advanceTimersToNextFrame();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
