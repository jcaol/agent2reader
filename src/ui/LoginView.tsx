import { type ReactNode, useEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import { keyOf } from "../lib/legacy";
import { type Challenge, getChallenge, LoginError, signIn } from "../lib/session";

const messages = (): Record<string, string> => ({
  bad_credentials: t("Wrong username or password."),
  rate_limited: t("Too many attempts. Wait a minute and try again."),
  login_not_configured: t("Sign-in isn't set up on this site yet."),
  bad_origin: t("Please sign in on this site directly."),
  offline: t("Can't reach the site. Check your network."),
});

const REMEMBER_KEY = "remember";

/** The last choice on this device; storage can be missing (private window), so it falls back to off. */
function rememberedChoice(): boolean {
  try {
    return localStorage.getItem(keyOf(REMEMBER_KEY)) === "1";
  } catch {
    return false;
  }
}

export function LoginView({ onSignedIn, expired, notice }: { onSignedIn: (user: string) => void; expired: boolean; notice?: ReactNode }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(rememberedChoice);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const challenge = useRef<Promise<Challenge> | null>(null);
  // Filled only by scripts that complete every field: people never see it.
  const trap = useRef<HTMLInputElement>(null);

  /** The token this form is sent with. One that could not be fetched is not kept: the next call asks again. */
  function formToken(): Promise<Challenge> {
    if (challenge.current) return challenge.current;
    const asked = getChallenge();
    challenge.current = asked;
    asked.catch(() => {
      if (challenge.current === asked) challenge.current = null;
    });
    return asked;
  }

  // Ahead of time, because the site refuses a token that is too fresh.
  useEffect(() => {
    const fetchAhead = () => {
      if (document.visibilityState === "visible") formToken().catch(() => undefined);
    };
    formToken().catch(() => undefined);
    window.addEventListener("online", fetchAhead);
    document.addEventListener("visibilitychange", fetchAhead);
    return () => {
      window.removeEventListener("online", fetchAhead);
      document.removeEventListener("visibilitychange", fetchAhead);
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      // A request from before the press may be about to fail in an outage that is over by now.
      const form = await (challenge.current ? formToken().catch(() => formToken()) : formToken());
      let user: string;
      try {
        user = await signIn(username.trim(), password, trap.current?.value ?? "", form, remember);
      } catch (err) {
        if (!(err instanceof LoginError) || err.code !== "stale_form") throw err;
        // The tab sat open too long: get a new form token and try once more.
        challenge.current = null;
        user = await signIn(username.trim(), password, trap.current?.value ?? "", await formToken(), remember);
      }
      try {
        localStorage.setItem(keyOf(REMEMBER_KEY), remember ? "1" : "0");
      } catch {
        /* private window: the choice is simply not kept */
      }
      onSignedIn(user);
    } catch (err) {
      const code = err instanceof LoginError ? err.code : "";
      setError(messages()[code] ?? t("Couldn't sign in. Please try again later."));
      challenge.current = null;
      formToken().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={(e) => void submit(e)}>
        <img src="./icon.svg" alt="" width="44" height="44" />
        <h1>agent2reader</h1>
        <p className="muted">{expired ? t("Your login has expired. Please sign in again.##on the sign-in page") : t("Please sign in.")}</p>
        {notice}
        <label className="field">
          <span>{t("Username")}</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="off" autoFocus required />
        </label>
        <label className="field">
          <span>{t("Password")}</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        <label className="check remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>
            {t("Remember me")}
            <small className="muted">{t("Stay signed in while you use it at least every 30 days; leave unticked on a shared computer")}</small>
          </span>
        </label>
        <div className="trap" aria-hidden="true">
          <label>Website<input ref={trap} name="website" tabIndex={-1} autoComplete="off" /></label>
        </div>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="btn primary wide" type="submit" disabled={busy}>{busy ? t("Signing in…") : t("Sign in")}</button>
      </form>
    </div>
  );
}
