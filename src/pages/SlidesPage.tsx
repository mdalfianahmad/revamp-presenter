/**
 * A resource page shown as slides (US-012): the page's slide images in the slide viewer. An
 * image that fails to load shows a placeholder with SLIDE-IMG and is logged once; the other
 * slides still work (AC5). An image that is in the offline cache is shown from it (`sources`,
 * US-043-AC5); what "Send to screen" sends is still the page's own list of addresses, plus
 * (session 11) the cached copies as data URLs for the audience window, which cannot open the
 * host's blob URLs.
 */
import { useCallback, useRef, useState } from "react";
import { useLogger } from "../log/react";
import { audienceSources } from "../offline/images";
import { SlideViewer } from "../slides/SlideViewer";
import type { SlideSection } from "../slides/sections";
import { fillMessage } from "../slides/strings";
import type { ExtractedPage } from "./extract";

export function SlidesPage({ title, page, sources = {}, sections }: { title: string; page: ExtractedPage; sources?: Record<string, string>; sections?: readonly SlideSection[] }) {
  const logger = useLogger();
  const [failed, setFailed] = useState<Record<number, string>>({});
  const logged = useRef(new Set<number>());
  const fail = useCallback(
    (i: number) => {
      if (logged.current.has(i)) return;
      logged.current.add(i);
      const message = fillMessage(logger.report("SLIDE-IMG", { index: i + 1 }), { n: i + 1 });
      setFailed((f) => ({ ...f, [i]: message }));
    },
    [logger],
  );
  const images = page.images;
  return (
    <SlideViewer
      count={images.length}
      sections={sections}
      renderSlide={(i) =>
        failed[i] !== undefined ? (
          <p className="slide-viewer__placeholder" data-slide-failed>
            {failed[i]}
          </p>
        ) : (
          <img key={images[i]} src={sources[images[i]] ?? images[i]} alt="" draggable={false} onError={() => fail(i)} />
        )
      }
      renderThumb={(i) => <img src={sources[images[i]] ?? images[i]} alt="" loading="lazy" draggable={false} />}
      sendContent={
        images.length > 0
          ? (index) => {
              const shown = audienceSources(images, sources);
              return { kind: "slides", title, payload: { images: [...images], index, ...(shown ? { sources: shown } : {}) } };
            }
          : null
      }
    />
  );
}
