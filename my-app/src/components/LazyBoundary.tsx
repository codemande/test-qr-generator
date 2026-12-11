import { Component, type ReactNode } from "react";
import { AlertIcon } from "./icons";

// Catches a lazily loaded part of the app that fails to download (offline, new deploy)
// and offers a reload instead of a blank page.
interface LazyBoundaryProps {
  /** What failed, for the message: "The scanner" */
  what: string;
  children: ReactNode;
}

export default class LazyBoundary extends Component<LazyBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error(error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="callout callout-error" role="alert">
        <AlertIcon />
        <span>
          {this.props.what} couldn&apos;t load. Check your connection, then{" "}
          <button type="button" className="btn-inline" onClick={() => {
              window.location.reload();
            }}>
            reload the page
          </button>
          .
        </span>
      </div>
    );
  }
}
