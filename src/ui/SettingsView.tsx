import { useEffect, useRef, useState } from "react";
import { baseUrl, Gateway } from "../lib/api";
import { AskError, testKey } from "../lib/ask";
import { textLang } from "../lib/content-lang";
import { day, type Lang, LANGS, langTag, t } from "../lib/i18n";
import { hostOf } from "../lib/links";
import { type AnswerLang, CLAUDE_MODELS, dropLists, FONT_MAX, FONT_MIN, newId, switchLang, type AskSettings } from "../lib/settings";
import { serverText } from "../lib/server-text";
import { siteHasLogin } from "../lib/session";
import type { Connection } from "../lib/types";
import { describeError } from "../App";
import { useApp } from "./ctx";
import { tx } from "./tx";
import { UsersPanel } from "./UsersPanel";
import { go } from "./router";

export function SettingsView() {
  const { settings, update, conn, syncNow, sync, session, logout, forget } = useApp();
  // Not known counts as a login: a form for a gateway token would be the wrong thing to fill in.
  const tokenSite = siteHasLogin(session, settings.connections) === false;
  const first = tokenSite && settings.connections.length === 0;
  /** The site cannot be asked who is signed in, but someone was: they must find the way out. */
  const unconfirmed = session.mode === "offline" && !tokenSite && settings.connections.some((c) => c.session);
  const setAsk = (patch: Partial<AskSettings>) => update((s) => ({ ask: { ...s.ask, ...patch } }));
  const ask = settings.ask;
  const customModel = ask.provider === "anthropic" && !CLAUDE_MODELS.some((m) => m.id === ask.model);
  // The text of the last paste into the key field: the key check runs by itself once the
  // saved key is that text (the paste event comes before the new value is saved).
  const [pasted, setPasted] = useState("");

  async function remove(c: Connection) {
    if (!window.confirm(t('Remove "{name}" and its copy on this device? (The KB itself is not affected.)', { name: c.label }))) return;
    // A copy the browser will not delete now is a leftover; the next start tries again.
    if (!(await forget(c.id))) window.alert(notDeleted());
    update((s) => {
      const rest = s.connections.filter((x) => x.id !== c.id);
      return { connections: rest, activeId: rest[0]?.id ?? "" };
    });
    dropLists(settings.connections.map((x) => x.id).filter((id) => id !== c.id));
  }

  async function resync() {
    if (!conn) return;
    if (!window.confirm(t("Clear the copy on this device and download it again?"))) return;
    if (await forget(conn.id)) window.location.reload();
    else window.alert(notDeleted());
  }

  const notDeleted = () => t("The browser did not let the copy on this device be deleted.");

  const roleLabel: Record<string, string> = {
    admin: t("Admin"),
    editor: t("Editor (can add answers)"),
    reader: t("Read only"),
  };
  const answerLangs: { id: AnswerLang; label: string }[] = [
    { id: "ui", label: t("Same as the interface") },
    { id: "question", label: t("Same as the question") },
    ...LANGS,
  ];

  return (
    <div className="page-col settings">
      <h1>{first ? t("Connect your KB") : t("Settings")}</h1>
      {first && (
        <p className="muted">
          {t(
            "This app reads your notes (a folder or S3) through a reader gateway. Storage access stays on the server; here you only need the gateway's address and token. For a gateway on this machine (loopback) the token can be left empty.",
          )}
        </p>
      )}

      {(session.mode === "user" || unconfirmed) && (
        <section className="card">
          <h2>{t("Account")}</h2>
          <div className="conn">
            <div>
              {session.mode === "user" ? (
                <>
                  {tx("Signed in: <b>{user}</b>", { b: (text) => <strong>{text}</strong> }, { user: session.user })}{" "}
                  {session.role && <span className="badge" title={t("Set by an admin")}>{roleLabel[session.role] ?? session.role}</span>}
                </>
              ) : t("The site can't be reached right now to confirm who is signed in. You can still sign out.")}
            </div>
            <button
              className="btn"
              onClick={() => {
                if (window.confirm(t("Sign out, and clear the KB copy, highlights and AI key on this device?"))) logout();
              }}
            >
              {t("Sign out")}
            </button>
          </div>
          <p className="muted small">{t(
              "Signing out deletes from this device: the KB copy with the pictures you looked at, your highlights and notes, starred and recently opened pages, the last place you were reading, and the Ask AI key, provider, address and model. The interface and answer languages, the appearance, the number of pages per question and the fact that this site has a sign-in stay; so do gateways you added yourself and their copies, which you remove separately. Sign out when you finish on a shared computer.",
            )}</p>
        </section>
      )}

      {session.mode === "user" && session.role === "admin" && <UsersPanel />}

      <section className="card">
        <h2>{t("Language")}</h2>
        <label className="field">
          <span>{t("Interface")}</span>
          <select value={settings.lang} onChange={(e) => update((s) => switchLang(s, e.target.value as Lang))}>
            {LANGS.map((l) => <option key={l.id} value={l.id} lang={langTag(l.id)}>{l.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{t("AI answers")}</span>
          <select value={ask.answerLang} onChange={(e) => setAsk({ answerLang: e.target.value as AnswerLang })}>
            {answerLangs.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        <p className="muted small">
          {t(
            "Pages and search snippets stay in their own language; AI answers are written in the language chosen here.",
          )}
        </p>
      </section>

      <section className="card">
        <h2>{t("KB connections")}</h2>
        {settings.connections.map((c) => (
          <div key={c.id} className="conn">
            <div>
              <strong lang={textLang(c.label)}>{c.label}</strong>
              <span className="muted"> · {c.session ? t("signed in on this site") : baseUrl(c)} · {t("KB “{name}”", { name: c.kb })}</span>
            </div>
            <div className="conn-actions">
              {c.id === conn?.id ? <span className="badge">{t("In use")}</span> : (
                <button className="link-btn" onClick={() => { update({ activeId: c.id }); go("#/"); }}>{t("Use")}</button>
              )}
              {!c.session && <button className="link-btn danger" onClick={() => void remove(c)}>{t("Remove")}</button>}
            </div>
          </div>
        ))}
        {tokenSite ? <AddConnection /> : (
          <details className="links"><summary>{t("Add another gateway (advanced)")}</summary><AddConnection /></details>
        )}
        {conn && (
          <p className="row-actions">
            <button className="btn" onClick={syncNow} disabled={sync.phase === "syncing"}>{t("Sync now")}</button>
            <button className="btn ghost" onClick={() => void resync()}>{t("Clear this copy and sync again")}</button>
            {sync.error && <span className="muted"> {sync.error}</span>}
          </p>
        )}
      </section>

      <section className="card">
        <h2>{t("Reading")}</h2>
        <label className="field">
          <span>{t("Appearance")}</span>
          <select value={settings.theme} onChange={(e) => update({ theme: e.target.value as typeof settings.theme })}>
            <option value="light">{t("Light")}</option><option value="dark">{t("Dark")}</option><option value="auto">{t("System##theme")}</option>
          </select>
        </label>
        <label className="field">
          <span>{t("Text size {size}px (lists, menus and pages scale together)", { size: settings.fontSize })}</span>
          <input type="range" min={FONT_MIN} max={FONT_MAX} value={settings.fontSize} onChange={(e) => update({ fontSize: Number(e.target.value) })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.images} onChange={(e) => update({ images: e.target.checked })} />
          {t(
            "Load images from other sites (those sites see your IP address; when off, tap an image to load it)",
          )}
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.serverSearch} onChange={(e) => update({ serverSearch: e.target.checked })} />
          {t(
            "Also search on the gateway (by keyword): your search words, and each whole question you put to Ask AI, are sent to it. When off, only the copy on this device is searched and neither goes to the gateway's search; a source page that Ask AI picks and this device does not hold is still fetched from the gateway.",
          )}
        </label>
      </section>

      <section className="card">
        <h2>{t("Ask AI (with your own key)")}</h2>
        <p className="muted small">
          {t(
            "The key is kept in this browser's localStorage only and goes straight from this device to the provider you choose, never through the server or into storage. When you ask, the question and the pages found go to that provider.",
          )}
        </p>
        <label className="field">
          <span>{t("Provider")}</span>
          <select
            value={ask.provider}
            onChange={(e) => {
              const provider = e.target.value as AskSettings["provider"];
              setAsk({ provider, model: provider === "anthropic" ? "claude-opus-5-5" : "" });
            }}
          >
            <option value="anthropic">Anthropic (Claude)</option>
            <option value="openai-compatible">{t("OpenAI-compatible endpoint (OpenRouter, Groq, local Ollama…)")}</option>
          </select>
        </label>
        {ask.provider === "openai-compatible" && (
          <label className="field">
            <span>{t("Base URL")}</span>
            <input value={ask.baseUrl} placeholder="https://openrouter.ai/api/v1" onChange={(e) => setAsk({ baseUrl: e.target.value.trim() })} />
          </label>
        )}
        <label className="field">
          <span>{t("API key")}</span>
          <input
            type="password"
            autoComplete="off"
            value={ask.apiKey}
            placeholder={ask.provider === "anthropic" ? "sk-ant-…" : t("May be empty for a local Ollama")}
            onChange={(e) => setAsk({ apiKey: e.target.value.trim() })}
            onPaste={(e) => setPasted(e.clipboardData.getData("text").trim())}
          />
        </label>
        {ask.provider === "anthropic" ? (
          <label className="field">
            <span>{t("Model")}</span>
            <select value={customModel ? "custom" : ask.model} onChange={(e) => setAsk({ model: e.target.value === "custom" ? "" : e.target.value })}>
              {CLAUDE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              <option value="custom">{t("Other (enter a model ID)")}</option>
            </select>
          </label>
        ) : null}
        {(ask.provider === "openai-compatible" || customModel) && (
          <label className="field">
            <span>{t("Model ID")}</span>
            <input value={ask.model} placeholder={ask.provider === "anthropic" ? "claude-…" : t("e.g. llama3.1")} onChange={(e) => setAsk({ model: e.target.value.trim() })} />
          </label>
        )}
        <KeyCheck ask={ask} pasted={pasted} />
        <label className="field">
          <span>{t("Pages sent per question: {n}", { n: ask.sources })}</span>
          <input type="range" min={3} max={15} value={ask.sources} onChange={(e) => setAsk({ sources: Number(e.target.value) })} />
        </label>
      </section>

      <p className="muted small app-version-row">
        agent2reader v{__APP_VERSION__}{__APP_COMMIT__ ? ` · ${__APP_COMMIT__}` : ""}{__APP_BUILT__ ? ` · ${t("built {date}##after the version", { date: day(__APP_BUILT__) })}` : ""}
      </p>
    </div>
  );
}

type CheckState = { phase: "idle" } | { phase: "busy" } | { phase: "ok"; ms: number; model: string } | { phase: "failed"; error: string };

/**
 * "Is my key usable?": one tiny request to the provider with the key and model as set.
 * Runs when asked, and by itself right after a key for Anthropic is pasted. With an address
 * of one's own the key waits for the button, next to the host it will go to: the address may
 * be a leftover, or someone else's. A changed key, model or provider clears an old result, so
 * a green tick always describes what is set now.
 */
function KeyCheck({ ask, pasted }: { ask: AskSettings; pasted: string }) {
  const [state, setState] = useState<CheckState>({ phase: "idle" });
  const abort = useRef<AbortController | null>(null);
  const setup = `${ask.provider}\n${ask.baseUrl}\n${ask.model}\n${ask.apiKey}`;
  const latest = useRef(ask);
  latest.current = ask;

  async function check() {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState({ phase: "busy" });
    try {
      const res = await testKey(latest.current, controller.signal);
      if (!controller.signal.aborted) setState({ phase: "ok", ...res });
    } catch (e) {
      if (controller.signal.aborted) return;
      setState({ phase: "failed", error: e instanceof AskError ? e.message : t("The test failed.") });
    }
  }

  // A different key or model: the old result no longer applies.
  useEffect(() => {
    abort.current?.abort();
    setState({ phase: "idle" });
  }, [setup]);

  // Pasted: test the new key once it has been saved, once per paste.
  const autoTested = useRef("");
  useEffect(() => {
    if (ask.provider === "anthropic" && pasted && ask.apiKey === pasted && autoTested.current !== pasted) {
      autoTested.current = pasted;
      void check();
    }
  }, [pasted, ask.apiKey]);

  useEffect(() => () => abort.current?.abort(), []);

  const host = ask.provider === "anthropic" ? "api.anthropic.com" : hostOf(ask.baseUrl) || ask.baseUrl || "?";
  const needsKey = ask.provider === "anthropic" && !ask.apiKey;
  return (
    <div className="key-check" aria-live="polite">
      <button type="button" className="btn" onClick={() => void check()} disabled={state.phase === "busy" || needsKey || !ask.model}>
        {state.phase === "busy" ? t("Testing…") : t("Test key")}
      </button>
      {state.phase === "ok" && (
        <span className="key-ok">✓ {t("Works ({model}, {ms} ms)", { model: state.model, ms: state.ms })}</span>
      )}
      {state.phase === "failed" && <span className="key-bad">✗ {state.error}</span>}
      {state.phase === "idle" && (
        <span className="muted small">{t("Sends one tiny request, with the key, to {host} to confirm the key and model work.", { host })}</span>
      )}
    </div>
  );
}

function AddConnection() {
  const { update } = useApp();
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [label, setLabel] = useState("");
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setState({ busy: true, error: "" });
    const clean = url.trim().replace(/\/+$/, "");
    try {
      // The gateway says which KB it serves; the user never types its name.
      const all = await new Gateway({ id: "", label: "", url: clean, token: token.trim(), kb: "" }).allKbs();
      const kbs = all.filter((kb) => kb.available !== false);
      if (all.length && !kbs.length) {
        const why = all.find((kb) => kb.problem)?.problem;
        throw new Error(why
          ? t("This gateway has not read its KBs completely yet. Try again in a minute ({why}).", { why: serverText(why) })
          : t("This gateway has not read its KBs completely yet. Try again in a minute."));
      }
      if (!kbs.length) throw new Error(t("This gateway offers no KB."));
      const added: Connection[] = kbs.map((kb) => ({
        id: newId(), label: label.trim() || kb.name, url: clean, token: token.trim(), kb: kb.name,
      }));
      update((s) => ({ connections: [...s.connections, ...added], activeId: added[0].id }));
      setUrl(""); setToken(""); setLabel("");
      setState({ busy: false, error: "" });
      go("#/");
    } catch (err) {
      setState({ busy: false, error: describeError(err) });
    }
  }

  return (
    <form className="add-conn" onSubmit={(e) => void add(e)}>
      <h3>{t("Add a KB")}</h3>
      <label className="field">
        <span>{t("Gateway address")}</span>
        <input value={url} placeholder={t("Empty = {url}", { url: baseUrl({ url: "" }) })} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoCapitalize="off" />
      </label>
      <label className="field">
        <span>{t("Token")}</span>
        <input type="password" autoComplete="off" value={token} placeholder={t("The gateway's bearer token (may be empty on this machine)")} onChange={(e) => setToken(e.target.value)} />
      </label>
      <label className="field">
        <span>{t("Display name (optional)")}</span>
        <input value={label} lang={textLang(label)} onChange={(e) => setLabel(e.target.value)} />
      </label>
      {state.error && <p className="notice error">{state.error}</p>}
      <button className="btn primary" type="submit" disabled={state.busy}>{state.busy ? t("Connecting…") : t("Connect")}</button>
    </form>
  );
}
