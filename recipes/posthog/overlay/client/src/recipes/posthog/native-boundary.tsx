import type { ReactNode } from "react";

// Metro uses the native implementation on iOS and Android only.
export function NativePostHogBoundary({ children }: { children: ReactNode }) {
  return children;
}
