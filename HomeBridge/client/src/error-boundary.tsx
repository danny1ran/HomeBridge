import { Component, type ErrorInfo, type ReactNode } from "react";
import { Empty } from "./components";
import { isMissingPageFile } from "./missing-page";

// Most of this site's pages arrive as separate files, fetched when a reader
// first opens them. If one of those fetches fails, React is left with nothing
// to render and unmounts everything, so the window goes white with no way
// back. A boundary keeps the site standing around the hole.

type Props = { children: ReactNode; pathname?: string };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("A page failed to render", error, info.componentStack);
  }
  componentDidUpdate(previous: Props) {
    // Going somewhere else has to clear the error, or every link the reader
    // tries from here looks broken too.
    if (this.state.error && previous.pathname !== this.props.pathname)
      this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = isMissingPageFile(error);
    return (
      <div className="page">
        <Empty
          primaryHeading
          title={
            stale
              ? "This page has been updated."
              : "Something went wrong on this page."
          }
          link="/map"
          label="Explore homes"
          action={
            stale ? (
              <button
                className="button"
                type="button"
                onClick={() => window.location.reload()}
              >
                Reload the page
              </button>
            ) : undefined
          }
        >
          {stale
            ? "A newer version of RabbitNest is available, so this page could not finish loading. Reloading will pick it up."
            : "The rest of the site is fine, so you can carry on from anywhere else. Nothing you saved has been lost."}
        </Empty>
      </div>
    );
  }
}
