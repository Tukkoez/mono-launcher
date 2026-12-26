import { Component, type ErrorInfo, type ReactNode } from "react";
import { Icon } from "./ui";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

                                                                            
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Mono page crashed", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel error-boundary" role="alert">
        <span className="setting-icon"><Icon name="alert" size={20} /></span>
        <div className="col">
          <h2>This page hit a snag</h2>
          <p className="muted small-text">{this.state.error.message || "An unexpected error occurred."}</p>
          <div className="save-actions">
            <button className="soft" onClick={() => this.setState({ error: null })}>Try again</button>
            <button className="ghost" onClick={() => window.location.reload()}>Reload launcher</button>
          </div>
        </div>
      </div>
    );
  }
}
