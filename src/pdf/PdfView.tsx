/**
 * The route `view:pdf`: a slot's PDF as slides (US-017), in the one slide viewer on a black
 * stage. The stored copy is read through the bridge and opened with pdf.js; each page is drawn
 * once, to fit, aspect ratio kept (AC2). Thumbnails are drawn only once in view (AC4).
 *
 * "Send to screen" sends kind `pdf` with the slot, the page shown and every page's image
 * (session 3's payload: the audience shows a page without pdf.js), so it is available once all
 * pages are drawn. Failures (US-018): no PDF for the slot (PDF-NONE, with a button to Settings),
 * a copy that is missing or unreadable (PDF-MISSING), a page that cannot be drawn (PDF-PAGE, the
 * other pages still work). Send is disabled in each; presenting state is never touched.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState } from "../config/react";
import type { PdfSlot, SlideSectionRecord } from "../config/schema";
import { detailFromError, userMessage } from "../log/errors";
import { useLogger } from "../log/react";
import { viewAttrs } from "../nav/attrs";
import { findNode } from "../nav/model";
import { useNav } from "../nav/NavProvider";
import { SendUnavailable } from "../slides/SendUnavailable";
import { SlideViewer } from "../slides/SlideViewer";
import { fillMessage } from "../slides/strings";
import type { PdfDoc } from "./engine";
import { BundledPdfView } from "./BundledPdfView";
import { failedPageImage, pageImages, type PageImages } from "./pages";
import { packagedFor } from "./packaged";
import { openPdf } from "./pdfjs";
import { PDF_SLOTS, slotLabel } from "./slots";
import { findAdded } from "../qasidah/added";
import { sectionsFor } from "../slides/sections";
import { PDF_SECTIONS } from "./limits";
import { PDF_STRINGS as S } from "./strings";
import { PDF_SETTINGS_TAB } from "../settings/screen/strings";
import "./pdf.css";

type Shown = { status: "loading" } | { status: "error"; code: "PDF-NONE" | "PDF-MISSING"; message: string } | { status: "ready"; doc: PdfDoc };

function PdfPage({ images, n, thumb, failed, onFail }: { images: PageImages; n: number; thumb?: boolean; failed?: string; onFail(n: number): void }) {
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

/** What a sent payload names: a slot, or (session 20) a qasidah added in the app. */
type PdfOrigin = { slot: PdfSlot } | { added: string };

function PdfSlides({ doc, origin, title }: { doc: PdfDoc; origin: PdfOrigin; title: string }) {
  const slot = "slot" in origin ? origin.slot : origin.added;
  const logger = useLogger();
  const images = useMemo(() => pageImages(doc), [doc]);
  const { config } = useConfigState();
  // US-058-AC4, AC5: sections from the settings file when it has them, else from the PDF's bookmarks.
  const [bookmarks, setBookmarks] = useState<SlideSectionRecord[]>([]);
  useEffect(() => {
    let live = true;
    doc.bookmarks().then(
      (list) => live && setBookmarks(list.length >= PDF_SECTIONS.min && list.length <= PDF_SECTIONS.max ? list : []),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [doc]);
  const own = sectionsFor(config.slides?.sections, `pdf:${slot}`, doc.pageCount);
  const sections = own.length > 0 ? own : sectionsFor({ bookmarks }, "bookmarks", doc.pageCount);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Record<number, string>>({});
  const [all, setAll] = useState<string[] | null>(null);
  const logged = useRef(new Set<number>());
  const fail = useCallback(
    (n: number) => {
      if (logged.current.has(n)) return;
      logged.current.add(n);
      const message = logger.report("PDF-PAGE", { node: slot, index: n });
      setFailed((f) => ({ ...f, [n]: message }));
    },
    [logger, slot],
  );
  // Draw every page in the background (after the first ones asked for) for Send.
  useEffect(() => {
    let live = true;
    (async () => {
      const out: string[] = [];
      for (let n = 1; n <= doc.pageCount; n++) {
        try {
          out.push(await images.get(n));
        } catch {
          if (!live) return;
          fail(n);
          out.push(failedPageImage(S.pageFailed));
        }
        if (!live) return;
      }
      setAll(out);
    })();
    return () => {
      live = false;
    };
  }, [doc, images, fail]);

  const pageOk = failed[index + 1] === undefined;
  return (
    <SlideViewer
      count={doc.pageCount}
      stage="black"
      sections={sections}
      onIndexChange={setIndex}
      renderSlide={(i) => <PdfPage key={i} images={images} n={i + 1} failed={failed[i + 1]} onFail={fail} />}
      renderThumb={(i) => <PdfPage images={images} n={i + 1} thumb failed={failed[i + 1]} onFail={fail} />}
      sendContent={all && pageOk ? (i) => ({ kind: "pdf", title, payload: { ...origin, pageCount: doc.pageCount, page: i + 1, pages: [...all] } }) : null}
    />
  );
}

/**
 * The route `view:pdf`. Session 17: an entry with a bundled `source` param (the Qasidah PDF, opened
 * from the Qasidah grid at `page`) shows the bundled PDF; every other entry is a slot, as before.
 */
export function PdfView() {
  const nav = useNav();
  const params = nav.current.params as { source?: string; page?: number; added?: string } | undefined;
  if (params?.source !== undefined) return <BundledPdfView source={params.source} startPage={Number(params.page ?? 1)} />;
  if (params?.added !== undefined) return <AddedPdfView id={String(params.added)} />;
  return <SlotPdfView />;
}

/**
 * Session 20 (Alfian's request, 5 December 2026): a qasidah added in the app from a PDF. Its copy is
 * read from the PDF store and shown as a slot's PDF is: from page 1, every page, sent whole. A record
 * or copy that cannot be opened shows QASIDAH-FILE, with Send unavailable. US-059: also a PDF uploaded
 * on the PDFs page (UPLOAD-FILE).
 */
function AddedPdfView({ id }: { id: string }) {
  const nav = useNav();
  const bridge = useHostBridge();
  const logger = useLogger();
  const { config } = useConfigState();
  const found = findAdded(config, id);
  const record = found?.record;
  const openCode = found?.openCode ?? "QASIDAH-FILE";
  const file = record?.file ?? null;
  const [opened, setOpened] = useState<{ file: string; shown: Shown } | null>(null);
  const [missing] = useState(() => (file === null ? logger.report("QASIDAH-FILE", { node: id }) : null));
  const shown: Shown =
    missing !== null || file === null
      ? { status: "error", code: "PDF-MISSING", message: missing ?? userMessage("QASIDAH-FILE") }
      : opened?.file === file
        ? opened.shown
        : { status: "loading" };

  useEffect(() => {
    if (!file) return;
    let live = true;
    let doc: PdfDoc | null = null;
    bridge
      .pdfRead(file)
      .then(openPdf)
      .then(
        (result) => {
          doc = result;
          if (live) setOpened({ file, shown: { status: "ready", doc: result } });
          else result.destroy();
        },
        (e: unknown) => {
          if (live) setOpened({ file, shown: { status: "error", code: "PDF-MISSING", message: logger.report(openCode, { ...detailFromError(e), node: id }) } });
        },
      );
    return () => {
      live = false;
      doc?.destroy();
    };
    // Opened once per file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, file]);

  const title = record?.transliteration ?? nav.current.label ?? "";
  return (
    <section className="pdf-view" {...viewAttrs(nav.current)} data-pdf-state={shown.status} data-pdf-added={id}>
      <div className="pdf-view__head">
        <h1 className="pdf-view__title">{title}</h1>
      </div>
      {shown.status === "loading" && <p className="pdf-view__loading">{S.loading}</p>}
      {shown.status === "error" && (
        <div className="pdf-view__failure">
          <p role="alert" className="pdf-view__error" data-pdf-error>
            {shown.message}
          </p>
          <SendUnavailable />
        </div>
      )}
      {shown.status === "ready" && file && <PdfSlides key={file} doc={shown.doc} origin={{ added: id }} title={title} />}
    </section>
  );
}

function SlotPdfView() {
  const nav = useNav();
  const bridge = useHostBridge();
  const logger = useLogger();
  const { config } = useConfigState();
  const node = nav.current.nodeId ? findNode(config.resources, nav.current.nodeId) : undefined;
  const param = (nav.current.params as { slot?: string } | undefined)?.slot ?? (node as { slot?: string } | undefined)?.slot;
  const slot = PDF_SLOTS.find((s) => s === param) ?? null;
  const record = slot ? config.pdf.slots[slot] : undefined;
  // US-058-AC3: with nothing chosen, the PDF packed with the app for this slot, when there is one.
  const packed = slot && !record ? packagedFor(slot) : null;
  const file = record?.file ?? (packed && `packed:${packed}`);
  const label = slot ? slotLabel(config.resources, slot) : (param ?? "");
  // The open result for `file`; anything older reads as loading (no reset inside the effect).
  const [opened, setOpened] = useState<{ file: string; shown: Shown } | null>(null);
  const none = !slot || !file;
  const shown: Shown = none
    ? { status: "error", code: "PDF-NONE", message: fillMessage(userMessage("PDF-NONE"), { slot: label }) }
    : opened?.file === file
      ? opened.shown
      : { status: "loading" };

  useEffect(() => {
    if (none) logger.report("PDF-NONE", { node: node?.id });
    // Logged once per opening of an empty slot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [none, slot]);

  useEffect(() => {
    if (!slot || !file) return;
    let live = true;
    let doc: PdfDoc | null = null;
    (packed ? bridge.readPackagedPdf(packed) : bridge.pdfRead(file))
      .then(openPdf)
      .then(
        (result) => {
          doc = result;
          if (live) setOpened({ file, shown: { status: "ready", doc: result } });
          else result.destroy();
        },
        (e: unknown) => {
          if (live) setOpened({ file, shown: { status: "error", code: "PDF-MISSING", message: logger.report("PDF-MISSING", { ...detailFromError(e), node: slot }) } });
        },
      );
    return () => {
      live = false;
      doc?.destroy();
    };
    // A new slot or a newly picked file opens again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, slot, file]);

  const title = node?.label ?? label;
  return (
    <section className="pdf-view" {...viewAttrs(nav.current)} data-pdf-state={shown.status}>
      <div className="pdf-view__head">
        <h1 className="pdf-view__title">{title}</h1>
      </div>
      {shown.status === "loading" && <p className="pdf-view__loading">{S.loading}</p>}
      {shown.status === "error" && (
        <div className="pdf-view__failure">
          <p role="alert" className="pdf-view__error" data-pdf-error>
            {shown.message}
          </p>
          {shown.code === "PDF-NONE" && (
            <button type="button" className="pdf-view__settings" onClick={() => nav.openRail("settings", PDF_SETTINGS_TAB)}>
              {S.openSettings}
            </button>
          )}
          <SendUnavailable />
        </div>
      )}
      {shown.status === "ready" && slot && <PdfSlides key={file} doc={shown.doc} origin={{ slot }} title={title} />}
    </section>
  );
}
