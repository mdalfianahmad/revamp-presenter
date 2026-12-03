// Vite asset URL with `no-inline` (always a file, never a data URL). Used for the pdf.js worker so
// its URL has its own module id and stays in the pdf.js chunk (see `pdfjs-lib.ts`).
declare module "*?no-inline&url" {
  const url: string;
  export default url;
}
