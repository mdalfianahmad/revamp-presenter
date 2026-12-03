import type { ReactNode } from "react";

const paths: Record<string, ReactNode> = {
  previous: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  scrollUp: <path d="M5 15l7-7 7 7" />,
  scrollDown: <path d="M5 9l7 7 7-7" />,
  zoomOut: (<><circle cx="11" cy="11" r="7" /><path d="M8 11h6M16.5 16.5L21 21" /></>),
  zoomIn: (<><circle cx="11" cy="11" r="7" /><path d="M8 11h6M11 8v6M16.5 16.5L21 21" /></>),
};

export function BarIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
