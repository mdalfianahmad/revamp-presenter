// Test helper: the real host shell on the in-memory bridge, with fixture content views
// registered as `view:page` and `view:pdf` routes. A fixture view keeps its own private state
// (slide, zoom, scroll, ticked verses) and offers the real "Send to screen" button.
import { useState } from "react";
import { expect } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { routes } from "../../../src/app/routes";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import { useConfigState } from "../../../src/config/react";
import type { AppConfig } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import { findNode } from "../../../src/nav/model";
import { useNav } from "../../../src/nav/NavProvider";
import { viewAttrs } from "../../../src/nav/attrs";
import { createMemoryBridge, type MemoryBridge } from "../../../src/platform/memory";
import { SendToScreen } from "../../../src/presenting/SendToScreen";
import { useHostKeys } from "../../../src/presenting/keys";
import type { LiveContent } from "../../../src/presenting/types";
import { configText, FIXED_CLOCK } from "./render-shell";
import { fixture, type FixtureKind } from "./presenting";

/** What each fixture view offers to send, by view; tests set it. */
export const fixtureContent: Record<string, FixtureKind> = { page: "slides", pdf: "pdf" };

/** Keys the fixture views' own handlers received through the key router, in order. */
export const hostKeys: string[] = [];

/** The live objects the fixture views hold (tests mutate them to prove Send took a copy). */
export const held: Record<string, LiveContent> = {};

function FixtureView({ name }: { name: string }) {
  const nav = useNav();
  const { config } = useConfigState();
  const node = nav.current.nodeId ? findNode(config.resources, nav.current.nodeId) : undefined;
  const [step, setStep] = useState(0);
  useHostKeys((e) => {
    hostKeys.push(e.key);
    return true;
  });
  const content = () => {
    const c = held[name] ?? (held[name] = fixture(fixtureContent[name]));
    c.title = node?.label ?? c.title;
    return c;
  };
  return (
    <section {...viewAttrs(nav.current)} data-fixture-view={name} data-host-step={step}>
      <p data-host-private>{`private ${name} step ${step}`}</p>
      <button type="button" data-host-change onClick={() => setStep((s) => s + 1)}>
        host change
      </button>
      <input aria-label="fixture search" data-fixture-input />
      <textarea aria-label="fixture notes" data-fixture-textarea />
      <div contentEditable suppressContentEditableWarning aria-label="fixture editable" data-fixture-editable />
      <SendToScreen content={content} />
    </section>
  );
}

const PageFixture = () => <FixtureView name="page" />;
const PdfFixture = () => <FixtureView name="pdf" />;

/** Register the fixture views once (tests only; the app registers its own views). */
export function registerFixtureViews() {
  // Session 5: the app now registers its own `view:page` and `view:pdf`; the fixture views go first so they win.
  if (!routes.some((r) => r.component === PageFixture)) routes.unshift({ id: "view:page", component: PageFixture });
  if (!routes.some((r) => r.component === PdfFixture)) routes.unshift({ id: "view:pdf", component: PdfFixture });
}

export function resetFixtures() {
  hostKeys.length = 0;
  for (const k of Object.keys(held)) delete held[k];
  fixtureContent.page = "slides";
  fixtureContent.pdf = "pdf";
}

export async function renderPresentingShell(options: { edit?: (c: AppConfig) => void; seed?: unknown } = {}) {
  registerFixtureViews();
  const mem: MemoryBridge = createMemoryBridge(options.seed ?? null, { files: { "config.json": configText(options.edit) } });
  const published: unknown[] = [];
  await mem.audience.onPresenting((s) => published.push(s));
  let store: ConfigStore | undefined;
  const utils = render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  // The host publishes once it has read the current state.
  await waitFor(() => expect(published.length).toBeGreaterThan(0));
  return { mem, published, store: () => store!, ...utils };
}

/** Count of `publishPresenting` calls so far. */
export const publishes = (mem: MemoryBridge) => mem.mutations.filter((m) => m === "publishPresenting").length;
