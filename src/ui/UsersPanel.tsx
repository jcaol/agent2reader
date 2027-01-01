import { useEffect, useState } from "react";
import { ApiError, type ManagedUser, type Role } from "../lib/api";
import { t } from "../lib/i18n";
import { serverText } from "../lib/server-text";
import { useApp } from "./ctx";

/**
 * Settings → Users, for admins on a site that keeps its users itself (the Cloudflare-only
 * reader). Add people with a role and the KBs they may see, change either, give a new
 * password, remove. A new password is shown once, here, and never again: hand it over
 * yourself. On a gateway site (users in a file) this panel does not appear.
 */
export function UsersPanel() {
  const { gateway, session } = useApp();
  const [data, setData] = useState<{ users: ManagedUser[]; kbs: string[] } | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [shown, setShown] = useState<{ name: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const roleLabel = (r: Role) => ({ admin: t("Admin"), editor: t("Editor"), reader: t("Reader##role") })[r];

  function explain(e: unknown): string {
    if (!(e instanceof ApiError)) return t("Could not reach the site; try again.");
    const known: Record<string, string> = {
      exists: t("That user name is taken."),
      bad_name: t("A user name is 1–64 letters, digits or . _ @ -."),
      no_kbs: t("An editor or reader needs at least one KB."),
      self: t("You cannot remove or demote yourself."),
      last_admin: t("The site must keep at least one admin."),
      unknown_kb: t("One of those KBs does not exist."),
    };
    return known[e.code] ?? serverText(e.message);
  }

  async function load() {
    if (!gateway) return;
    try {
      setData(await gateway.users());
    } catch (e) {
      setError(explain(e));
      setData(null);
    }
  }

  useEffect(() => {
    void load();
  }, [gateway]);

  /** Run one change, then reload the list. True when it worked. */
  async function act(fn: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      await fn();
      return true;
    } catch (e) {
      setError(explain(e));
      return false;
    } finally {
      setBusy(false);
      await load();
    }
  }

  if (!gateway || data === undefined || data === null) return null;
  const me = session.mode === "user" ? session.user : "";

  return (
    <section className="card users-panel">
      <h2>{t("Users")}</h2>
      <p className="muted small">
        {t(
          "Admins see every KB, can save answers and manage users; editors see their KBs and can save answers; readers can only read. Changes apply at once.",
        )}
      </p>
      {shown && (
        <div className="notice password-once" role="status">
          <p>
            {t('Password for "{name}" (shown this once; hand it over privately):', { name: shown.name })}
          </p>
          <p className="password-row">
            <code>{shown.password}</code>
            <button type="button" className="btn" onClick={() => void navigator.clipboard?.writeText(shown.password)}>{t("Copy")}</button>
            <button type="button" className="link-btn" onClick={() => setShown(null)}>{t("Hide")}</button>
          </p>
        </div>
      )}
      {error && <p className="notice error">{error}</p>}

      <div className="user-list">
        {data.users.map((u) => (
          <div key={u.name} className="user-row">
            <div className="user-head">
              <strong>{u.name}</strong>
              {u.name === me && <span className="badge">{t("You")}</span>}
              <select
                aria-label={t("Role of {name}", { name: u.name })}
                value={u.role}
                disabled={busy || u.name === me}
                onChange={(e) => {
                  const role = e.target.value as Role;
                  void act(() => gateway.changeUser(u.name, role === "admin" ? { role } : { role, kbs: u.kbs ?? data.kbs.slice(0, 1) }));
                }}
              >
                {(["admin", "editor", "reader"] as Role[]).map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
              </select>
              <span className="user-actions">
                <button
                  type="button"
                  className="link-btn"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(t('Make a new password for "{name}"? Their current sign-ins end at once.', { name: u.name }))) return;
                    void act(async () => setShown({ name: u.name, password: (await gateway.newPassword(u.name)).password }));
                  }}
                >
                  {t("New password")}
                </button>
                {u.name !== me && (
                  <button
                    type="button"
                    className="link-btn danger"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm(t('Remove "{name}"? They are signed out at once and can no longer sign in.', { name: u.name }))) return;
                      void act(() => gateway.removeUser(u.name));
                    }}
                  >
                    {t("Remove")}
                  </button>
                )}
              </span>
            </div>
            {u.role === "admin" ? (
              <p className="muted small">{t("Every KB")}</p>
            ) : (
              <KbChecks
                all={data.kbs}
                chosen={u.kbs ?? []}
                disabled={busy}
                onChange={(kbs) => void act(() => gateway.changeUser(u.name, { kbs }))}
              />
            )}
          </div>
        ))}
      </div>

      <AddUser kbs={data.kbs} busy={busy} roleLabel={roleLabel} onAdd={(user) => act(async () => setShown({ name: user.name, password: (await gateway.addUser(user)).password }))} />
    </section>
  );
}

function KbChecks({ all, chosen, disabled, onChange }: { all: string[]; chosen: string[]; disabled: boolean; onChange: (kbs: string[]) => void }) {
  return (
    <div className="kb-checks" role="group" aria-label={t("KBs they may see")}>
      {all.map((kb) => (
        <label key={kb} className="check inline">
          <input
            type="checkbox"
            checked={chosen.includes(kb)}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked ? [...chosen, kb] : chosen.filter((k) => k !== kb))}
          />
          {kb}
        </label>
      ))}
    </div>
  );
}

function AddUser({ kbs, busy, roleLabel, onAdd }: { kbs: string[]; busy: boolean; roleLabel: (r: Role) => string; onAdd: (u: ManagedUser) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("reader");
  const [chosen, setChosen] = useState<string[]>([]);
  const ready = name.trim() && (role === "admin" || chosen.length > 0);
  return (
    <form
      className="add-user"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        void onAdd({ name: name.trim(), role, kbs: role === "admin" ? null : chosen }).then((ok) => {
          if (!ok) return; // keep what was typed, the error says what to fix
          setName("");
          setChosen([]);
        });
      }}
    >
      <h3>{t("Add a user")}</h3>
      <div className="add-user-row">
        <label className="field">
          <span>{t("User name")}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="off" autoComplete="off" spellCheck={false} maxLength={64} />
        </label>
        <label className="field">
          <span>{t("Role")}</span>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {(["reader", "editor", "admin"] as Role[]).map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
          </select>
        </label>
      </div>
      {role !== "admin" && <KbChecks all={kbs} chosen={chosen} disabled={busy} onChange={setChosen} />}
      <button className="btn primary" type="submit" disabled={busy || !ready}>{t("Add and make a password")}</button>
    </form>
  );
}
