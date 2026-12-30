import type { ReactNode } from "react";

const paths: Record<string, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  present: (<><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M8 20h8M12 16v4" /></>),
  black: <rect x="4" y="5" width="16" height="12" rx="1.5" fill="currentColor" />,
  quran: <path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z" />,
  sunnah: (<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>),
  // Session 17: Resources (a shelf of books) and Qasidah (a grid of tiles).
  resources: (<><path d="M4 4h4v16H4zM10 4h4v16h-4z" /><path d="M16 5l3.5-1 2.5 15.5-3.5 1z" /></>),
  qasidah: (<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>),
  // US-058 Mawlid (a crescent and star), US-059 PDFs (a page with an up arrow).
  mawlid: (<><path d="M15 4a8 8 0 1 0 5 12.5A7 7 0 0 1 15 4z" /><path d="M19 5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z" /></>),
  pdfs: (<><path d="M6 3h8l5 5v13H6z" /><path d="M14 3v5h5M12.5 18v-6M10 14.5l2.5-2.5 2.5 2.5" /></>),
  settings: (<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
  back: <path d="M15 5l-7 7 7 7" />,
};

export function Icon({ name, size = 22 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
