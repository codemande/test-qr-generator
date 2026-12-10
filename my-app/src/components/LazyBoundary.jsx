import { Component } from "react";
import { AlertIcon } from "./icons.jsx";

// Catches a lazily loaded part of the app that fails to download (offline, new deploy)
// and offers a reload instead of a blank page.
export default class LazyBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="callout callout-error" role="alert">
        <AlertIcon />
        <span>
          {this.props.what} couldn&apos;t load. Check your connection, then{" "}
          <button type="button" className="btn-inline" onClick={() => window.location.reload()}>
            reload the page
          </button>
          .
        </span>
      </div>
    );
  }
}
