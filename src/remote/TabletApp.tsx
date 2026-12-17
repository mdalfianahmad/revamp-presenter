/**
 * The tablet page (PRD area K, US-052): the audience window's own renderer, drawn at the stage
 * size inside one fixed-size element and scaled as one piece to the screen. The page only reads
 * the stream; nothing a person does on it sends anything or changes the picture.
 *
 * - One renderer: `AudienceRenderer` is mounted as it is; the page copies none of its markup or CSS.
 * - One transform: the stage element has the stage's width and height and one `transform`
 *   (translate and scale). No font size, line break or page break is changed to fit.
 * - Black until there is a picture: before the first event, and while the view is null, only the
 *   black screen (US-052-AC7). A view that is not a valid view leaves the last picture.
 * - A slide image that fails shows the slide placeholder and is asked for again every
 *   `slideRetryMs` until it loads (S32-retry); the audience window does not retry.
 * - Connection lost: the picture stays; after `markDelayMs` a grey dot shows in the corner and
 *   goes when the stream is back (US-052-AC9, AC10).
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AudienceRenderer } from "../audience/render/AudienceRenderer";
import { seedConfig } from "../config/seed";
import type { RemoteEvent, TabletBridge } from "../platform/remote";
import type { AudienceView } from "../presenting/types";
import type { TabletEnv } from "./env";
import { fit, resolveStage } from "./fit";
import { REMOTE_PAGE } from "./limits";
import { createMark } from "./mark";
import { createPreloader, neighbourImages } from "./preload";
import { createLatest } from "./coalesce";
import { createBuildGuard } from "./reload";
import { parseTabletView } from "./view";
import "./remote.css";

/** The idle screen of a view that names none: the config default, as the audience window uses. */
const DEFAULT_IDLE = seedConfig().idle.screen;

export interface TabletAppProps {
  bridge: TabletBridge;
  env: TabletEnv;
}

/** What is on screen: the view and the stage it was laid out at. */
interface Picture {
  view: AudienceView;
  stage: { width: number; height: number };
}

export function TabletApp({ bridge, env }: TabletAppProps) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [screen, setScreen] = useState(() => env.screen());

  const guard = useMemo(
    () =>
      createBuildGuard({
        timers: env.timers,
        now: env.now,
        storage: env.storage,
        reload: env.reload,
        stampKey: REMOTE_PAGE.reloadStampKey,
        minIntervalMs: REMOTE_PAGE.reloadMinIntervalMs,
      }),
    [env],
  );
  const preloader = useMemo(() => createPreloader(env.loadImage), [env]);
  // A slide image that fails is asked for again while its placeholder shows (S32-retry).
  const slideRetry = useMemo(() => ({ ms: REMOTE_PAGE.slideRetryMs, timers: env.timers }), [env]);
  const mark = useMemo(() => createMark(env.timers, REMOTE_PAGE.markDelayMs), [env]);
  const markShown = useSyncExternalStore(mark.subscribe, mark.shown);

  // The stream: listen first, then start reading.
  useEffect(() => {
    let active = true;
    const stops: (() => void)[] = [];
    const draw = (event: RemoteEvent) => {
      guard.seen(event.build);
      if (event.view === null) {
        setPicture(null);
        return;
      }
      const view = parseTabletView(event.view, DEFAULT_IDLE);
      // Not a view of the five kinds, idle or black: the last picture stays.
      if (view) setPicture({ view, stage: resolveStage(event.stage) });
    };
    // Only the newest of the events that arrived since the last draw is drawn (S29-freeze).
    const latest = createLatest(env.defer, draw);
    stops.push(latest.stop);
    const onEvent = (event: RemoteEvent) => latest.push(event);
    void Promise.all([bridge.onRemote(onEvent), bridge.onConnection(mark.connection)]).then((unsubscribers) => {
      if (!active) {
        unsubscribers.forEach((u) => u());
        return;
      }
      stops.push(...unsubscribers);
      bridge.connect();
    });
    return () => {
      active = false;
      stops.forEach((s) => s());
      bridge.close();
    };
  }, [bridge, guard, mark, env]);

  useEffect(
    () => () => {
      mark.dispose();
      guard.dispose();
      preloader.clear();
    },
    [mark, guard, preloader],
  );

  // Rotating or resizing the screen re-fits the same picture: no reload, no new connection.
  useEffect(() => env.onResize(() => setScreen(env.screen())), [env]);

  // Images next to the current page, as soon as a page is shown.
  const view = picture?.view ?? null;
  useEffect(() => preloader.want(neighbourImages(view, REMOTE_PAGE.preloadDistance)), [view, preloader]);

  // The first touch asks for full screen (a browser only allows it after a touch); the context menu is never shown.
  useEffect(() => {
    const first = () => env.requestFullscreen();
    const noMenu = (e: Event) => e.preventDefault();
    document.addEventListener("touchend", first, { once: true });
    document.addEventListener("contextmenu", noMenu);
    return () => {
      document.removeEventListener("touchend", first);
      document.removeEventListener("contextmenu", noMenu);
    };
  }, [env]);

  const stage = picture?.stage;
  const placed = stage ? fit(stage, screen) : null;
  return (
    <div className="remote-screen" data-remote-screen>
      {picture && stage && placed && (
        <div
          className="remote-stage"
          data-remote-stage
          style={{ width: `${stage.width}px`, height: `${stage.height}px`, transform: `translate(${placed.left}px, ${placed.top}px) scale(${placed.scale})` }}
        >
          <AudienceRenderer view={picture.view} width={stage.width} height={stage.height} parse={parseTabletView} slideRetry={slideRetry} />
        </div>
      )}
      {markShown && <div className="remote-mark" data-remote-mark />}
    </div>
  );
}
