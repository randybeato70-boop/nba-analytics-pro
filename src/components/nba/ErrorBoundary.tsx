"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import ErrorFallback from "./ErrorFallback";

type Props = { children: ReactNode; compact?: boolean };
type State = { error: unknown };

/** Error Boundary de React: captura fallos de renderizado sin tumbar la pestaña en Safari/iOS. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (typeof console !== "undefined") {
      console.error("ErrorBoundary:", error, info.componentStack);
    }
  }

  private retry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error !== null) {
      return <ErrorFallback error={this.state.error} onRetry={this.retry} compact={this.props.compact} />;
    }
    return this.props.children;
  }
}
