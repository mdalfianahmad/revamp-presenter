/**
 * Session 17 (Alfian's request, 4 December 2026): the PDF slide view for a PDF bundled with the app
 * (the Qasidah PDF), opened from the Qasidah grid at a qasidah's first page. Same slide viewer, same
 * pdf.js engine and the same page images as a slot's PDF (US-017 analogue): counter, previous, next
 * and a lazy thumbnail strip over the whole PDF (not clamped to the qasidah).
 *
 * A slot's PDF is sent whole; this one has 1206 pages, so "Send to screen" sends kind `pdf` with the
 * bundled source and the outline section around the page shown (a qasidah, or a front-matter
 * section): those pages are drawn in the background whenever the shown page enters another
 * section, and Send is available once they are. The audience shows `pages[page - 1]` exactly as for
 * a slot; Next and Previous on the live control bar move within that section.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { detailFromError } from "../log/errors";
import { useLogger } from "../log/react";
import { viewAttrs } from "../nav/attrs";
import { useNav } from "../nav/NavProvider";
import type { LiveContent } from "../presenting/types";
import { sectionAt, type PdfSection } from "../qasidah/index";
import { QASIDAH_PDF, type BundledPdfSource } from "../qasidah/source";
import { QASIDAH_STRINGS } from "../qasidah/strings";
import { SendUnavailable } from "../slides/SendUnavailable";
import { SlideViewer } from "../slides/SlideViewer";
import type { PdfDoc } from "./engine";
import { failedPageImage, pageImages, type PageImages } from "./pages";
import { openPdf } from "./pdfjs";
import { PDF_STRINGS as S } from "./strings";
import "./pdf.css";

type Shown = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; doc: PdfDoc };

function Page({ images, n, thumb, failed, onFail }: { images: PageImages; n: number; thumb?: boolean; failed?: string; onFail(n: number): void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    images.get(n).then(
      (url) => live && setSrc(url),
      () => live && onFail(n),
    );
    return () => {
      live = false;
    };
  }, [images, n, onFail]);
  if (failed !== undefined) {
    return thumb ? <span className="slide-thumb__n">{n}</span> : <p className="slide-viewer__placeholder" data-slide-failed>{failed}</p>;
  }
  return src ? <img src={src} alt="" draggable={false} /> : null;
}

function BundledSlides({ doc, source, startPage }: { doc: PdfDoc; source: BundledPdfSource; startPage: number }) {
  const logger = useLogger();
  const images = useMemo(() => pageImages(doc), [doc]);
  const [index, setIndex] = useState(() => Math.min(doc.pageCount, Math.max(1, startPage)) - 1);
  const [failed, setFailed] = useState<Record<number, string>>({});
  /** The section whose pages are all drawn, with those pages, for Send. */
  const [drawn, setDrawn] = useState<{ section: PdfSection; pages: string[] } | null>(null);
  const logged = useRef(new Set<number>());
  const fail = useCallback(
    (n: number) => {
      if (logged.current.has(n)) return;
      logged.current.add(n);
      const message = logger.report("PDF-PAGE", { node: source, index: n });
      setFailed((f) => ({ ...f, [n]: message }));
    },
    [logger, source],
  );
  const section = sectionAt(index + 1);
  // Draw the shown page's section in the background for Send (after the pages already asked for).
  useEffect(() => {
    let live = true;
    (async () => {
      const out: string[] = [];
      for (let n = section.startPage; n <= Math.min(section.endPage, doc.pageCount); n++) {
        try {
          out.push(await images.get(n));
        } catch {
          if (!live) return;
          fail(n);
          out.push(failedPageImage(S.pageFailed));
        }
        if (!live) return;
      }
      setDrawn({ section, pages: out });
    })();
    return () => {
      live = false;
    };
  }, [doc, images, fail, section]);

  const page = index + 1;
  const ready = drawn !== null && drawn.section === section && failed[page] === undefined;
  const send = (i: number): LiveContent => {
    const d = drawn!;
    return {
      kind: "pdf",
      title: d.section.title,
      payload: { source, firstPage: d.section.startPage, pageCount: d.pages.length, page: i + 1 - d.section.startPage + 1, pages: [...d.pages] },
    };
  };
  return (
    <SlideViewer
      count={doc.pageCount}
      stage="black"
      initialIndex={index}
      onIndexChange={setIndex}
      renderSlide={(i) => <Page key={i} images={images} n={i + 1} failed={failed[i + 1]} onFail={fail} />}
      renderThumb={(i) => <Page images={images} n={i + 1} thumb failed={failed[i + 1]} onFail={fail} />}
      sendContent={ready ? send : null}
    />
  );
}

export function BundledPdfView({ source, startPage }: { source: string; startPage: number }) {
  const nav = useNav();
  const bridge = useHostBridge();
  const logger = useLogger();
  const known = source === QASIDAH_PDF.source ? QASIDAH_PDF.source : null;
  const [shown, setShown] = useState<Shown>(() => (known ? { status: "loading" } : { status: "error", message: logger.report("QASIDAH-PDF", { node: source }) }));

  useEffect(() => {
    if (!known) return;
    let live = true;
    let doc: PdfDoc | null = null;
    bridge
      .readPackagedPdf(known)
      .then(openPdf)
      .then(
        (result) => {
          doc = result;
          if (live) setShown({ status: "ready", doc: result });
          else result.destroy();
        },
        (e: unknown) => {
          if (live) setShown({ status: "error", message: logger.report("QASIDAH-PDF", { ...detailFromError(e), node: known }) });
        },
      );
    return () => {
      live = false;
      doc?.destroy();
    };
    // Opened once per view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, known]);

  return (
    <section className="pdf-view" {...viewAttrs(nav.current)} data-pdf-state={shown.status} data-pdf-source={source}>
      <div className="pdf-view__head">
        <h1 className="pdf-view__title">{nav.current.label ?? ""}</h1>
      </div>
      {shown.status === "loading" && <p className="pdf-view__loading">{QASIDAH_STRINGS.loading}</p>}
      {shown.status === "error" && (
        <div className="pdf-view__failure">
          <p role="alert" className="pdf-view__error" data-pdf-error>
            {shown.message}
          </p>
          <SendUnavailable />
        </div>
      )}
      {shown.status === "ready" && known && <BundledSlides doc={shown.doc} source={known} startPage={startPage} />}
    </section>
  );
}
