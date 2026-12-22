"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  fallback?: ReactNode;
  sectionName?: string;
  children: ReactNode;
};

type State = {
  hasError: boolean;
  error: Error | null;
};

export class ChartErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[ChartErrorBoundary] ${this.props.sectionName ?? "unknown"}:`, error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div role="alert" className="rounded-lg bg-sunken p-6 text-center text-sm">
          <p className="font-medium text-critical">
            {this.props.sectionName ? `「${this.props.sectionName}」を` : ""}表示できませんでした
          </p>
          <p className="mt-1 text-ink-2">ページを再読み込みしてください。</p>
        </div>
      );
    }
    return this.props.children;
  }
}
