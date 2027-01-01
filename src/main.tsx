import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadLang } from "./lib/i18n";
import { moveIn } from "./lib/legacy";
import { loadSettings } from "./lib/settings";
import "./styles.css";

const start = () =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
// Data an earlier version left under another name first: everything after this reads it.
// Then the words of the chosen language, so the app does not open in English and then change.
// Not for long: without them it does open in English (useLanguage goes on trying, and says so).
void moveIn()
  .then(() => Promise.race([loadLang(loadSettings().lang).catch(() => undefined), new Promise((done) => setTimeout(done, 3000))]))
  .then(start);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    /* the app works without it, just not offline on a cold start */
  });
}
