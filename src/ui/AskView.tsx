import { useEffect, useMemo, useRef, useState } from "react";
import { ask, AskError, fitSources, linkCitations, sourceKind, type Source, type Turn } from "../lib/ask";
import { textLang } from "../lib/content-lang";
import { hostOf, MARKDOWN_EXT, pageHref } from "../lib/links";
import { renderMarkdown } from "../lib/markdown";
import { retrieve } from "../lib/search";
import { CLAUDE_MODELS } from "../lib/settings";
import { KindBadge } from "./common";
import { describeError } from "../App";
import { useApp } from "./ctx";
import { Own, OwnList, PageTitle, put, SLOT } from "./own";
import { gap, num, t, tn } from "../lib/i18n";
import { tx } from "./tx";

export function AskView({ initial = "" }: { initial?: string }) {
  const { kb, contents, gateway, settings, ensurePage, whenLoaded, update, conn, syncNow, sync, tell } = useApp();
  const cfg = settings.ask;
  // Whether this KB's gateway takes saved answers (an older gateway does not say: no).
  // "unknown": it has not answered yet, or could not be reached; "later": the server cannot say
  // while it has not read the KB. Asked again after each sync.
  const [saving, setSaving] = useState<Saving>("unknown");
  const canSave = saving === "yes";
  /** The answer on its way, for a question that is through before it. */
  const check = useRef<Promise<Saving>>(Promise.resolve("unknown"));
  // A question takes a while: what counts at its end is what the screen says then.
  const live = useRef({ gateway, saving, wanted: cfg.saveAnswers });
  live.current = { gateway, saving, wanted: cfg.saveAnswers };
  useEffect(() => setSaving("unknown"), [gateway, conn?.kb]);
  useEffect(() => {
    let stale = false;
    check.current = (gateway?.allKbs() ?? Promise.reject(new Error("no gateway"))).then(
      (list): Saving => {
        const info = list.find((k) => k.name === conn?.kb);
        return info?.available === false ? "later" : info?.can_save === true ? "yes" : "no";
      },
      (): Saving => "unknown",
    );
    void check.current.then((found) => {
      // What was known stays: a bad moment of the server does not turn saving off.
      if (!stale) setSaving((now) => (found === "unknown" || (found === "later" && now === "yes") ? now : found));
    });
    return () => {
      stale = true;
    };
  }, [gateway, conn?.kb, sync.syncedAt]);
  /** Counts the conversations: what is still being saved for an earlier one is not reported in this one. */
  const talk = useRef(0);
  /** This view is on the screen. If not, what became of an answer is said elsewhere (`tell`). */
  const here = useRef(true);
  const save = async (index: number, turn: Turn, pending?: Promise<Saving>) => {
    const from = talk.current;
    const patchTurn = (fields: Partial<Turn>) => {
      if (!here.current && fields.saveError) tell(t("The answer to your last question: {what}", { what: fields.saveError }));
      if (talk.current === from) setTurns((list) => list.map((t, i) => (i === index ? { ...t, ...fields } : t)));
    };
    if (!gateway) return;
    patchTurn({ saveError: undefined, saving: pending ? "waiting" : "sent" });
    try {
      // Still "unknown" after this: the server is asked to save it, and says itself why not.
      const found = await pending;
      if (pending && !live.current.wanted) return patchTurn({ saving: undefined }); // the box was unticked meanwhile
      if (found === "no" || found === "later") return patchTurn({ saving: undefined, saveError: notSaved(found) });
      patchTurn({ saving: "sent" });
      const { path } = await gateway.saveAnswer({
        question: turn.question,
        answer: turn.answer,
        sources: turn.sources.map((s) => ({ n: s.n, path: s.path })),
        model: turn.model,
      });
      patchTurn({ saving: undefined, saved: path });
      syncNow(); // the new page shows up in the lists and in search
    } catch (e) {
      patchTurn({ saving: undefined, saveError: describeError(e) });
    }
  };
  const [turns, setTurns] = useState<Turn[]>([]);
  // A question handed over from elsewhere (the map) is filled in, never sent: asking spends the reader's own key.
  const [question, setQuestion] = useState(initial);
  const [busy, setBusy] = useState<"" | "retrieving" | "answering">("");
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  /** Citation numbers stay stable for the whole conversation. */
  const numbers = useRef(new Map<string, number>());
  const end = useRef<HTMLDivElement>(null);
  /** A question is on its way, and its answer was to be saved. */
  const owed = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      abort.current?.abort();
      // The answer goes with the view: when another KB is opened, or another part of the app.
      if (owed.current && live.current.wanted) tell(t("You left Ask before the answer was finished, so it was not added to the KB."));
    };
  }, []);

  const providerName =
    cfg.provider === "anthropic" ? "Anthropic" : hostOf(cfg.baseUrl) || t("your configured endpoint");
  const ready = cfg.model && (cfg.provider === "anthropic" ? cfg.apiKey : cfg.baseUrl);

  async function submit() {
    const q = question.trim();
    if (!q || busy || !kb) return;
    setError("");
    setBusy("retrieving");
    const controller = new AbortController();
    abort.current = controller;
    // The box was ticked when this was sent: then the answer is saved, or the reader is told it was not.
    const asked = cfg.saveAnswers && (saving === "yes" || saving === "unknown");
    owed.current = asked;
    const checking = check.current;
    let answer = "";
    try {
      // 1. Which pages?
      await whenLoaded(); // ranking on this device reads every page kept here
      const paths = await retrieve(q, cfg.sources, kb, contents, settings.serverSearch ? gateway : null);

      // 2. Their text, numbered.
      const found: Source[] = [];
      for (const path of paths.slice(0, cfg.sources)) {
        const page = kb.get(path);
        const text = page && (await ensurePage(path).catch(() => undefined));
        if (!page || !text) continue;
        let n = numbers.current.get(path);
        if (!n) {
          n = numbers.current.size + 1;
          numbers.current.set(path, n);
        }
        found.push({ n, path, title: page.title, kind: sourceKind(page), text });
      }
      const { used, dropped } = fitSources(found, kb.notes);

      // 3. Ask, streaming the answer into the last turn.
      const history = turns;
      const index = history.length;
      setTurns([...history, { question: q, sources: used, answer: "", model: cfg.model }]);
      setQuestion("");
      setBusy("answering");
      const patch = (fields: Partial<Turn>) =>
        setTurns((list) => list.map((t, i) => (i === list.length - 1 ? { ...t, ...fields } : t)));
      const result = await ask(cfg, history, q, used, (delta) => {
        answer += delta;
        patch({ answer });
        end.current?.scrollIntoView({ block: "end" });
      }, controller.signal);
      const sameKb = live.current.gateway === gateway;
      const wanted = live.current.wanted; // unticked or ticked while the answer was written
      const notes = [
        result.note,
        result.note && asked && wanted && answer.trim() ? t("It is not a finished answer, so it was not added to the KB by itself.") : "",
        used.length === 0 ? t("No relevant pages found in the KB; the model has no sources to cite.") : "",
      ].filter(Boolean);
      patch({ note: notes.join(gap()) || undefined, dropped: dropped.map((s) => s.title) });
      // Default: a finished answer goes into the KB. An ad-hoc question is asked with the box unticked.
      const now = sameKb ? live.current.saving : saving;
      if (wanted && answer.trim() && !result.note && !controller.signal.aborted && (asked || now === "yes")) {
        const known = now === "unknown" ? (sameKb ? check.current : checking) : Promise.resolve(now);
        void save(index, { question: q, sources: used, answer, model: cfg.model }, known);
      }
    } catch (e) {
      setError([
        e instanceof AskError ? e.message : t("Error: {what}", { what: e instanceof Error ? e.message : String(e) }),
        asked && live.current.wanted && answer.trim() ? t("The unfinished answer was not added to the KB by itself.") : "",
      ].filter(Boolean).join(" "));
    } finally {
      setBusy("");
      owed.current = false;
      abort.current = null;
    }
  }

  if (!kb) return null;
  return (
    <div className="page-col ask">
      <header className="home-head">
        <h1>{t("Ask AI")}</h1>
        <p className="muted">
          {tx(
            "Ask this KB with your own key. Each question finds the {n} most relevant pages and sends them with the question <b>directly</b> from this device to {provider} ({model}). The key is stored only in this browser and never passes through the gateway.",
            { b: (text) => <strong>{text}</strong> },
            { n: cfg.sources, provider: providerName, model: cfg.model || t("no model chosen") },
          )}
          {gap()}
          {settings.serverSearch
            ? t("To find the pages, the question also goes to your gateway's search; turn server search off in Settings to avoid that.")
            : t("Server search is off: the pages are found on this device, and the question does not go to your gateway unless you add the answer to the KB. A source page that is picked and not on this device is still fetched from the gateway.")}
        </p>
        {!ready && (
          <p className="notice">
            {tx("Not set up yet: go to <a>Settings → Ask AI</a> and enter an API key and model.", { a: (text) => <a href="#/settings">{text}</a> })}
          </p>
        )}
      </header>

      {turns.map((turn, i) => (
        <AnswerCard
          key={i} turn={turn} streaming={busy === "answering" && i === turns.length - 1}
          canSave={canSave || (saving === "unknown" && !!turn.saveError)} onSave={() => void save(i, turn)}
        />
      ))}
      {busy === "retrieving" && <p className="muted">{t("Finding relevant pages…")}</p>}
      {error && <p className="notice error">{error}</p>}
      <div ref={end} />

      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <textarea
          value={question}
          lang={textLang(question)}
          rows={2}
          placeholder={turns.length ? t("Ask a follow-up…") : t("e.g. What do we know about Redis Cluster?")}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <div className="ask-actions">
          <label className="check save-toggle" title={saving !== "no" ? "" : t("This KB does not accept saved answers, or your role is read-only")}>
            <input
              type="checkbox"
              checked={(canSave || saving === "unknown") && cfg.saveAnswers}
              disabled={!canSave && saving !== "unknown"}
              onChange={(e) => update((s) => ({ ask: { ...s.ask, saveAnswers: e.target.checked } }))}
            />
            {canSave ? t("Add answer to KB")
              : saving === "unknown" ? t("Add answer to KB (the server has not said yet whether it takes answers)")
              : saving === "later" ? t("Cannot add to KB right now (the server has not read it completely)")
              : t("Cannot add to KB (not enabled, or read-only)")}
          </label>
          {turns.length > 0 && !busy && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                talk.current += 1;
                setTurns([]);
                numbers.current = new Map();
                setError("");
              }}
            >
              {t("New conversation")}
            </button>
          )}
          {busy ? (
            <button type="button" className="btn" onClick={() => abort.current?.abort()}>{t("Stop")}</button>
          ) : (
            <button type="submit" className="btn primary" disabled={!ready || !question.trim()}>{t("Ask")}</button>
          )}
        </div>
      </form>
      {cfg.provider === "anthropic" && CLAUDE_MODELS.find((m) => m.id === cfg.model)?.fallbacks && (
        <p className="muted small">{t("If {model}'s safety classifier refuses, the API retries once with a fallback model (may cost extra).", { model: cfg.model })}</p>
      )}
    </div>
  );
}

/** Whether answers can be saved: see where it is asked, in AskView. */
type Saving = "yes" | "no" | "later" | "unknown";

const notSaved = (why: "no" | "later"): string =>
  why === "no"
    ? t("Not added to the KB: it does not accept saved answers, or your role is read-only.")
    : t("Not added to the KB: the server has not read it completely yet. Try again in a while.");

/**
 * What a save does next, so nobody expects the wiki to change at once. In an agent2kb KB the
 * answer waits in outputs/ for the compiler (a2kb compile), which the reader never runs; in
 * the other layouts nothing rewrites pages, so it stays a note of its own.
 */
function savedNote(path: string) {
  const link = { a: () => <a href={pageHref(path)} lang={textLang(path)}>{path}</a> };
  return path.startsWith("outputs/")
    ? tx(
        "✓ Added to KB: <a>file</a>. It is searchable now; it is folded into the wiki pages when a2kb compile next runs on the backend (as derived context, never as a source).",
        link,
      )
    : tx("✓ Added to KB: <a>file</a>. Saved as a note of its own; no other page changes.", link);
}

function AnswerCard({ turn, streaming, canSave, onSave }: { turn: Turn; streaming: boolean; canSave: boolean; onSave: () => void }) {
  const { kb, settings } = useApp();
  const html = useMemo(() => {
    if (!kb || !turn.answer) return "";
    const linked = linkCitations(turn.answer, turn.sources, pageHref);
    // A model's answer is as untrusted as a page: same sanitiser, and no remote images.
    return renderMarkdown(linked, { resolve: (raw) => kb.resolve(raw), images: false }).html;
  }, [kb, turn.answer, turn.sources]);
  return (
    <section className="turn">
      <p className="turn-q" lang={textLang(turn.question)}>{turn.question}</p>
      {html ? <div className="prose" lang={textLang(turn.answer)} dangerouslySetInnerHTML={{ __html: html }} /> : streaming && <p className="muted">{t("Thinking…")}</p>}
      {(turn.note || !!turn.dropped?.length) && (
        <p className="notice">
          {turn.note}{turn.note && turn.dropped?.length ? gap() : ""}
          {!!turn.dropped?.length && put(
            tn(turn.dropped.length, "{n} page was not sent to the model due to the length limit: {titles}", "{n} pages were not sent to the model due to the length limit: {titles}", { titles: SLOT }),
            <OwnList items={turn.dropped.map((title) => <Own text={title} />)} />,
          )}
        </p>
      )}
      {!streaming && turn.answer && (
        <p className="save-line">
          {turn.saved ? (
            <span className="muted small">{savedNote(turn.saved)}</span>
          ) : turn.saving === "sent" || (turn.saving && settings.ask.saveAnswers) ? (
            <span className="muted small">{t("Adding to the KB…")}</span>
          ) : canSave ? (
            <button className="btn" onClick={onSave}>{turn.saveError ? t("Retry adding to KB") : t("Add to KB")}</button>
          ) : null}
          <button className="btn ghost" onClick={() => downloadAnswer(turn)}>{t("Download .md")}</button>
          {turn.saveError && <span className="notice error">{turn.saveError}</span>}
        </p>
      )}
      {turn.sources.length > 0 && (
        <details className="links" open={!streaming}>
          <summary>{t("Pages sent to the model")}<span className="count">{num(turn.sources.length)}</span></summary>
          <ol className="sources">
            {turn.sources.map((s) => (
              <li key={s.n} value={s.n}>
                <a href={pageHref(s.path)}>{kb?.get(s.path) ? <PageTitle page={kb.get(s.path)!} /> : <Own text={s.title} />}</a>
                {kb?.get(s.path) && <KindBadge page={kb.get(s.path)!} />}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

/** The answer as a Markdown file on this device: for a gateway that does not take saves, or to keep a copy. */
function downloadAnswer(turn: Turn) {
  const sources = turn.sources.map((s) => `${s.n}. [[${s.path.replace(MARKDOWN_EXT, "").replace(/^wiki\//, "")}|${s.title}]]`);
  const text = [`# Query: ${turn.question}`, "", turn.answer.trim(), "", ...(sources.length ? ["## Sources", "", ...sources, ""] : [])].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  a.download = `${turn.question.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "answer"}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
}
