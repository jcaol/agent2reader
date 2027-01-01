// Community detection and layout take a few seconds on a large KB: off the main thread,
// so the app stays responsive and the map can be watched settling.
import { computeLayout, type LayoutInput, type LayoutResult } from "./map-layout";

export type LayoutMessage =
  | { type: "communities"; l1: Int32Array; l2: Int32Array }
  | { type: "progress"; xy: Float32Array; done: number; total: number }
  | ({ type: "done" } & LayoutResult)
  | { type: "error"; message: string };

const scope = self as unknown as { postMessage(message: LayoutMessage): void; onmessage: ((e: MessageEvent<LayoutInput>) => void) | null };

scope.onmessage = (event) => {
  try {
    const result = computeLayout(event.data, {
      communities: (l1, l2) => scope.postMessage({ type: "communities", l1, l2 }),
      progress: (xy, done, total) => scope.postMessage({ type: "progress", xy, done, total }),
    });
    scope.postMessage({ type: "done", ...result });
  } catch (error) {
    scope.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
