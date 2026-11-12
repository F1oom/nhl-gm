/**
 * If a page crashes, show what happened and a way out instead of a blank
 * screen; the rest of the app (the top bar) keeps working. Resets when you
 * move to another page.
 */
import { Component, type ReactNode } from "react";

export default class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="callout bad" role="alert" style={{ alignItems: "flex-start", flexDirection: "column", gap: "var(--sp-2)" }}>
        <strong>This page hit an error and couldn't be shown.</strong>
        <span className="small">Your save is safe. Reload the page, or pick another page from the menus above. The error was: {this.state.error.message}</span>
        <button className="btn btn-sm" onClick={() => window.location.reload()}>Reload</button>
      </section>
    );
  }
}
