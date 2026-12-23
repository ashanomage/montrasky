import { Component, type ReactNode } from "react";

/** One panel failing must not take the sky down with it: it says so and can be closed. */
export class Safe extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <aside className="panel" role="alert"><div className="panel-body">
        <h2 className="tok-name">This panel stopped working</h2><p className="note">The rest of the sky is fine. Close this and open it again.</p>
        <button type="button" className="btn-ghost" onClick={this.props.onClose}>Close</button>
      </div></aside>
    );
  }
}
