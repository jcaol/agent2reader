import { Component, type ReactNode } from "react";
import { t } from "../lib/i18n";

/**
 * Catches a view that could not be loaded or drawn, so the menu stays and the reader can go
 * on. The usual cause is a tab left open across a release: the file it wants is gone from the
 * server, and only a reload gets the new one (React remembers a failed `lazy` for good).
 */
export class ViewBoundary extends Component<{ view: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(before: { view: string }) {
    if (this.state.failed && before.view !== this.props.view) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="waiting" role="alert">
        <h2>{t("Could not load this view")}</h2>
        <p>
          {t(
            "The app may have just been updated, or you are offline. Reloading usually fixes it; your copy and highlights are not affected.",
          )}
        </p>
        <button className="btn primary" onClick={() => window.location.reload()}>{t("Reload")}</button>
      </div>
    );
  }
}
