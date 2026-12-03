// @vitest-environment jsdom
// US-042 Prepare for offline: the run itself (AC1 to AC4, AC6, AC8) on the in-memory bridge and the disk page store.
import { describe, expect, test, vi } from "vitest";
import { createDiskPageStore } from "../../src/offline/disk-store";
import { encodeBody, parseRecord } from "../../src/offline/record";
import { extractHtml, extractPage } from "../../src/pages/extract";
import { jsonUrl } from "../../src/pages/url";
import { bytesOf, DOA_HTML, DOA_JSON, harness, type Harness, IMG, jsonPage, JSON_TYPE, png, slidesBody, target, TEXT_ONLY_JSON } from "./helpers/prepare-env";
import { deferred } from "./helpers/offline-shell";

const A = "https://www.example.test/a";
const B = "https://www.example.test/b";
const C = "https://www.example.test/c";
const DOA = extractPage(DOA_JSON, "application/json")!;
const TEXT = extractPage(TEXT_ONLY_JSON, "application/json")!;
const OLD = { title: "Old", html: "<p>old copy</p>", images: [] as string[] };

describe("US-042-AC1 what is fetched and stored", () => {
  test("US-042-AC1: fetches every page node's URL and every slide image those pages reference, and stores them in the cache", async () => {
    const two = [IMG("c1"), IMG("c2")];
    const h = harness({
      pages: { ...jsonPage(A, DOA_JSON), ...jsonPage(B, TEXT_ONLY_JSON), ...jsonPage(C, slidesBody("Third", two)) },
      images: Object.fromEntries([...DOA.images, ...two].map((u, i) => [u, png(i)])),
    });
    const summary = await h.run([target("a", A), target("b", B), target("c", C)]);
    expect(summary.failed).toEqual([]);
    expect(summary.notSaved).toEqual([]);
    expect(summary.saved.map((i) => [i.kind, i.url])).toEqual([
      ["page", A], ...DOA.images.map((u) => ["image", u]),
      ["page", B],
      ["page", C], ...two.map((u) => ["image", u]),
    ]);
    // The pages are in the cache, keyed by URL, as the view would have stored them.
    const store = createDiskPageStore(h.mem.host);
    expect((await store.getEntry(A))!.page).toEqual(DOA);
    expect((await store.getEntry(A))!.found).toBe("slides");
    expect((await store.getEntry(B))!.page).toEqual(TEXT);
    expect((await store.getEntry(B))!.found).toBe("text");
    expect((await store.getEntry(C))!.fetchedAt).toBe("2026-12-03T10:00:00.000Z");
    // Every image is in the cache with its exact bytes and content type.
    const images = h.mem.cacheImages();
    expect(Object.keys(images).sort()).toEqual([...DOA.images, ...two].sort());
    expect(Array.from(images[DOA.images[3]].bytes)).toEqual(Array.from(bytesOf(3)));
    expect(images[two[1]].contentType).toBe("image/png");
    expect(await h.mem.host.cacheStats()).toMatchObject({ pages: 3, images: 11 });
  });

  test("US-042-AC1: a page is fetched the way the view fetches it: the JSON form first", async () => {
    const h = harness({ pages: jsonPage(B, TEXT_ONLY_JSON) });
    await h.run([target("b", B)]);
    expect(h.mem.fetchCalls()).toEqual([jsonUrl(B)]);
  });

  test("US-042-AC1: when the JSON form has no main content the HTML page is fetched and stored", async () => {
    const h = harness({
      pages: { [jsonUrl(A)]: { status: 200, contentType: JSON_TYPE, body: "{}" }, [A]: { status: 200, contentType: "text/html", body: DOA_HTML } },
      images: Object.fromEntries(extractHtml(DOA_HTML).images.map((u, i) => [u, png(i)])),
    });
    const summary = await h.run([target("a", A)]);
    expect(h.mem.fetchCalls()).toEqual([jsonUrl(A), A]);
    expect(summary.failed).toEqual([]);
    expect((await createDiskPageStore(h.mem.host).getEntry(A))!.page).toEqual(extractHtml(DOA_HTML));
    expect(summary.saved.filter((i) => i.kind === "image").length).toBe(extractHtml(DOA_HTML).images.length);
  });

  test("US-042-AC1: Arabic and translation text is stored exactly as fetched", async () => {
    const h = harness({ pages: jsonPage(B, TEXT_ONLY_JSON) });
    await h.run([target("b", B)]);
    const stored = parseRecord(h.mem.cachePages()[B], B)!;
    expect(stored.page.html).toBe(TEXT.html);
    expect(stored.page.html).toContain("يَا رَحْمَنُ");
    expect(stored.page.html).toContain("Spaces  kept.");
  });

  test("US-042-AC1: an image listed by two pages is fetched once", async () => {
    const shared = IMG("shared");
    const h = harness({ pages: { ...jsonPage(A, slidesBody("A", [shared])), ...jsonPage(B, slidesBody("B", [shared, IMG("own")])) }, images: { [shared]: png(1), [IMG("own")]: png(2) } });
    await h.run([target("a", A), target("b", B)]);
    expect(h.mem.imageFetchCalls()).toEqual([shared, IMG("own")]);
  });

  test("US-042-AC1: with no page nodes nothing is fetched and nothing is stored", async () => {
    const h = harness();
    const summary = await h.run([]);
    expect(summary).toMatchObject({ saved: [], failed: [], notSaved: [], cancelled: false });
    expect(h.mem.fetchCalls()).toEqual([]);
    expect(h.mem.mutations).toEqual([]);
  });

  test("US-042-AC1: a link that is not http or https is refused and reported, with no request", async () => {
    const h = harness();
    const summary = await h.run([target("x", "ftp://www.example.test/x")]);
    expect(summary.failed.map((i) => [i.url, i.code])).toEqual([["ftp://www.example.test/x", "PAGE-URL-SCHEME"]]);
    expect(h.mem.fetchCalls()).toEqual([]);
  });
});

describe("US-042-AC2 progress and Cancel", () => {
  test('US-042-AC2: progress reports "n of total" and the name of the item in progress', async () => {
    const two = [IMG("p1"), IMG("p2")];
    const h = harness({ pages: { ...jsonPage(A, slidesBody("A", two)), ...jsonPage(B, TEXT_ONLY_JSON) }, images: { [two[0]]: png(1), [two[1]]: png(2) } });
    await h.run([target("a", A, "First page"), target("b", B, "Second page")]);
    // The total grows by a page's images once the page has been fetched.
    expect(h.progress).toEqual([
      { n: 1, total: 2, name: "First page" },
      { n: 2, total: 4, name: "First page, slide 1" },
      { n: 3, total: 4, name: "First page, slide 2" },
      { n: 4, total: 4, name: "Second page" },
    ]);
  });

  test("US-042-AC2: Cancel stops after the current item: it is finished, and nothing later is started", async () => {
    const two = [IMG("k1"), IMG("k2")];
    const h = harness({ pages: { ...jsonPage(A, slidesBody("A", two)), ...jsonPage(B, TEXT_ONLY_JSON) }, images: { [two[0]]: png(1), [two[1]]: png(2) } });
    // Cancel is pressed while the page A item is in progress.
    h.stopWhen((p) => p.name === "Page a");
    const summary = await h.run([target("a", A), target("b", B)]);
    expect(summary.cancelled).toBe(true);
    expect(summary.saved.map((i) => i.url)).toEqual([A]);
    expect(summary.failed).toEqual([]);
    expect(summary.notSaved).toEqual([]);
    expect(h.mem.fetchCalls()).toEqual([jsonUrl(A)]);
    expect(h.mem.imageFetchCalls()).toEqual([]);
    expect(Object.keys(h.mem.cachePages())).toEqual([A]);
    expect(h.mem.cacheState()).toBeNull();
  });

  test("US-042-AC2: Cancel pressed during an image finishes that image and stops", async () => {
    const two = [IMG("m1"), IMG("m2"), IMG("m3")];
    const h = harness({ pages: jsonPage(A, slidesBody("A", two)), images: Object.fromEntries(two.map((u, i) => [u, png(i)])) });
    h.stopWhen((p) => p.name === "Page a, slide 2");
    const summary = await h.run([target("a", A)]);
    expect(summary.cancelled).toBe(true);
    expect(summary.saved.map((i) => i.url)).toEqual([A, two[0], two[1]]);
    expect(h.mem.imageFetchCalls()).toEqual([two[0], two[1]]);
    expect(Object.keys(h.mem.cacheImages()).sort()).toEqual([two[0], two[1]]);
  });
});

describe("US-042-AC3 a failed or cancelled item leaves the previous copy intact", () => {
  test("US-042-AC3: a page write killed halfway leaves the previous cached copy, and the other items still run", async () => {
    const h = harness({ pages: { ...jsonPage(A, DOA_JSON), ...jsonPage(B, TEXT_ONLY_JSON) }, images: Object.fromEntries(DOA.images.map((u, i) => [u, png(i)])) });
    h.mem.seedCachePage(A, "2026-11-01T00:00:00.000Z", encodeBody(OLD, "text"));
    const before = h.mem.cachePages()[A];
    h.mem.killNextCacheWrite();
    const summary = await h.run([target("a", A), target("b", B)]);
    expect(summary.failed.map((i) => [i.url, i.code])).toEqual([[A, "CACHE-WRITE"]]);
    expect(h.mem.cachePages()[A]).toBe(before);
    expect(parseRecord(h.mem.cachePages()[A], A)!.page).toEqual(OLD);
    expect(h.mem.cacheTemps()).toHaveLength(1);
    // The next page was still prepared; the failed page's images were not fetched (the page is not saved).
    expect(summary.saved.map((i) => i.url)).toEqual([B]);
    expect(h.mem.imageFetchCalls()).toEqual([]);
  });

  test("US-042-AC3: an image write killed halfway leaves the previous cached image, and the next image still runs", async () => {
    const two = [IMG("w1"), IMG("w2")];
    const h = harness({ pages: jsonPage(A, slidesBody("A", two)), images: { [two[0]]: { contentType: "image/png", bytes: bytesOf(7) }, [two[1]]: png(2) } });
    // An earlier run stored w1; the website now has different bytes for it.
    await h.mem.host.cacheImageFetch(two[0]);
    const before = h.mem.cacheImages()[two[0]];
    h.mem.setImage(two[0], { contentType: "image/jpeg", bytes: new Uint8Array([9, 9, 9, 9]) });
    h.mem.killNextCacheWrite("image");
    const summary = await h.run([target("a", A)]);
    expect(summary.failed.map((i) => [i.url, i.code])).toEqual([[two[0], "CACHE-WRITE"]]);
    expect(h.mem.cacheImages()[two[0]]).toEqual(before);
    expect(summary.saved.map((i) => i.url)).toEqual([A, two[1]]);
    expect(h.mem.cacheTemps()).toHaveLength(1);
  });

  test("US-042-AC3: a fetch that fails leaves the previous cached copy of that page and of its image", async () => {
    const h = harness({ pages: jsonPage(A, "gone", 404) });
    h.mem.seedCachePage(A, "2026-11-01T00:00:00.000Z", encodeBody(OLD, "text"));
    h.mem.setImage(IMG("old"), png(4));
    await h.mem.host.cacheImageFetch(IMG("old"));
    const pages = h.mem.cachePages();
    const images = h.mem.cacheImages();
    const summary = await h.run([target("a", A)]);
    expect(summary.failed.map((i) => [i.url, i.code])).toEqual([[A, "PAGE-404"]]);
    expect(h.mem.cachePages()).toEqual(pages);
    expect(h.mem.cacheImages()).toEqual(images);
  });

  test("US-042-AC3: a cancelled run leaves the copies of the items it did not reach exactly as they were", async () => {
    const h = harness({ pages: { ...jsonPage(A, DOA_JSON), ...jsonPage(B, TEXT_ONLY_JSON), ...jsonPage(C, TEXT_ONLY_JSON) } });
    h.mem.seedCachePage(B, "2026-11-01T00:00:00.000Z", encodeBody(OLD, "text"));
    h.mem.seedCachePage(C, "2026-11-02T00:00:00.000Z", encodeBody(OLD, "text"));
    const untouched = { B: h.mem.cachePages()[B], C: h.mem.cachePages()[C] };
    h.stopWhen((p) => p.name === "Page a");
    await h.run([target("a", A), target("b", B), target("c", C)]);
    expect(h.mem.cachePages()[B]).toBe(untouched.B);
    expect(h.mem.cachePages()[C]).toBe(untouched.C);
    expect(h.mem.fetchCalls()).toEqual([jsonUrl(A)]);
  });

  test("US-042-AC3: a successful item replaces the previous copy completely", async () => {
    const h = harness({ pages: jsonPage(B, TEXT_ONLY_JSON) });
    h.mem.seedCachePage(B, "2026-11-01T00:00:00.000Z", encodeBody(OLD, "text"));
    await h.run([target("b", B)]);
    const stored = parseRecord(h.mem.cachePages()[B], B)!;
    expect(stored.page).toEqual(TEXT);
    expect(stored.fetchedAt).toBe("2026-12-03T10:00:00.000Z");
    expect(h.mem.cacheTemps()).toEqual([]);
  });
});

describe("US-042-AC4 the summary", () => {
  test("US-042-AC4: the summary lists saved items and failed items with the URL and error code for each failure", async () => {
    const imgs = [IMG("s1"), IMG("s2"), IMG("s3")];
    const h = harness({
      pages: { ...jsonPage(A, slidesBody("A", imgs)), ...jsonPage(B, "nope", 404), [jsonUrl(C)]: { error: "timeout" } },
      images: { [imgs[0]]: png(1), [imgs[1]]: { error: "not-found" }, [imgs[2]]: { error: "timeout" } },
    });
    const summary = await h.run([target("a", A, "Alpha"), target("b", B, "Beta"), target("c", C, "Gamma")]);
    expect(summary.saved.map((i) => [i.name, i.url])).toEqual([["Alpha", A], ["Alpha, slide 1", imgs[0]]]);
    expect(summary.failed.map((i) => [i.name, i.url, i.code])).toEqual([
      ["Alpha, slide 2", imgs[1], "PAGE-404"],
      ["Alpha, slide 3", imgs[2], "PAGE-FETCH-TIMEOUT"],
      ["Beta", B, "PAGE-404"],
      ["Gamma", C, "PAGE-FETCH-TIMEOUT"],
    ]);
    expect(summary.cancelled).toBe(false);
  });

  test("US-042-AC4: each failure is logged with its code and URL", async () => {
    const h = harness({ pages: jsonPage(B, "nope", 404) });
    await h.run([target("b", B)]);
    expect(h.mem.logLines().filter((l) => l.includes("PAGE-404") && l.includes(`url=${B}`))).toHaveLength(1);
  });
});

describe("US-042-AC6 editing a URL while preparing", () => {
  test("US-042-AC6: a URL edited while its page is being fetched is marked not saved, and the cache is not written for it", async () => {
    const hold = deferred<{ status: number; contentType: string; body: string }>();
    const asked: string[] = [];
    const h: Harness = harness({
      pages: { ...jsonPage(A, slidesBody("A", [IMG("e1")])), ...jsonPage(B, TEXT_ONLY_JSON) },
      images: { [IMG("e1")]: png(1) },
      override: (host) => ({
        fetchPage: (url) => {
          asked.push(url);
          if (url !== jsonUrl(A)) return host.fetchPage(url);
          // Alpha's fetch is under way: the person edits its link, then the answer arrives.
          h.urls.set("a", "https://www.example.test/a-new");
          return hold.promise;
        },
      }),
    });
    h.mem.seedCachePage(A, "2026-11-01T00:00:00.000Z", encodeBody(OLD, "text"));
    const before = h.mem.cachePages()[A];
    const running = h.run([target("a", A, "Alpha"), target("b", B, "Beta")]);
    await vi.waitFor(() => expect(asked).toEqual([jsonUrl(A)]));
    hold.resolve({ status: 200, contentType: JSON_TYPE, body: slidesBody("A", [IMG("e1")]) });
    const summary = await running;
    expect(summary.notSaved.map((i) => [i.name, i.url])).toEqual([["Alpha", A]]);
    expect(summary.failed).toEqual([]);
    expect(summary.saved.map((i) => i.url)).toEqual([B]);
    // The old copy is intact, the edited link was not fetched, no image of the old page was fetched.
    expect(h.mem.cachePages()[A]).toBe(before);
    expect(h.mem.cachePages()["https://www.example.test/a-new"]).toBeUndefined();
    expect(asked).toEqual([jsonUrl(A), jsonUrl(B)]);
    expect(h.mem.imageFetchCalls()).toEqual([]);
    expect(h.mem.cacheTemps()).toEqual([]);
  });

  test("US-042-AC6: a URL edited before its turn is marked not saved without being fetched", async () => {
    const h = harness({ pages: { ...jsonPage(A, TEXT_ONLY_JSON), ...jsonPage(B, TEXT_ONLY_JSON) } });
    // The edit happens while Alpha is in progress, before the run reaches Beta.
    h.stopWhen((p) => {
      if (p.name === "Alpha") h.urls.set("b", "https://www.example.test/b-new");
      return false;
    });
    const summary = await h.run([target("a", A, "Alpha"), target("b", B, "Beta")]);
    expect(summary.notSaved.map((i) => [i.name, i.url])).toEqual([["Beta", B]]);
    expect(h.mem.fetchCalls()).toEqual([jsonUrl(A)]);
  });

  test("US-042-AC6: a URL edited while an image is being fetched: that image finishes, the remaining images are marked not saved", async () => {
    const imgs = [IMG("f1"), IMG("f2"), IMG("f3")];
    const h: Harness = harness({
      pages: jsonPage(A, slidesBody("A", imgs)),
      images: Object.fromEntries(imgs.map((u, i) => [u, png(i)])),
      override: (host) => ({
        cacheImageFetch: async (url) => {
          if (url === imgs[0]) h.urls.set("a", "https://www.example.test/a-new"); // the edit lands while slide 1 is in flight
          return host.cacheImageFetch(url);
        },
      }),
    });
    const summary = await h.run([target("a", A)]);
    // Slide 1 was already being fetched: it finished, and its file is its own (keyed by the image URL).
    expect(summary.saved.map((i) => i.url)).toEqual([A, imgs[0]]);
    expect(summary.notSaved.map((i) => i.url)).toEqual([imgs[1], imgs[2]]);
    expect(h.mem.imageFetchCalls()).toEqual([imgs[0]]);
  });
});

describe("US-042-AC8 no network", () => {
  test("US-042-AC8: running with no network ends with every item failed with PAGE-OFFLINE and no cached copy removed", async () => {
    const h = harness();
    h.mem.seedCachePage(A, "2026-11-01T00:00:00.000Z", encodeBody(OLD, "text"));
    h.mem.seedCachePage(B, "2026-11-02T00:00:00.000Z", encodeBody(TEXT, "text"));
    h.mem.setImage(IMG("keep"), png(5));
    await h.mem.host.cacheImageFetch(IMG("keep"));
    h.mem.setImage(IMG("keep"), { error: "offline" });
    const pages = h.mem.cachePages();
    const images = h.mem.cacheImages();
    const state = h.mem.cacheState();
    const summary = await h.run([target("a", A), target("b", B), target("c", C)]);
    expect(summary.failed.map((i) => [i.url, i.code])).toEqual([[A, "PAGE-OFFLINE"], [B, "PAGE-OFFLINE"], [C, "PAGE-OFFLINE"]]);
    expect(summary.saved).toEqual([]);
    expect(summary.notSaved).toEqual([]);
    expect(h.mem.cachePages()).toEqual(pages);
    expect(h.mem.cacheImages()).toEqual(images);
    expect(h.mem.cacheState()).toBe(state);
  });

  test("US-042-AC8: an image that cannot be fetched because the network went away is a PAGE-OFFLINE failure and the earlier copy stays", async () => {
    const h = harness({ pages: jsonPage(A, slidesBody("A", [IMG("n1")])), images: { [IMG("n1")]: { error: "offline" } } });
    h.mem.setImage(IMG("n1"), png(2));
    await h.mem.host.cacheImageFetch(IMG("n1"));
    h.mem.setImage(IMG("n1"), { error: "offline" });
    const images = h.mem.cacheImages();
    const summary = await h.run([target("a", A)]);
    expect(summary.failed.map((i) => [i.url, i.code])).toEqual([[IMG("n1"), "PAGE-OFFLINE"]]);
    expect(h.mem.cacheImages()).toEqual(images);
  });
});

describe("US-042-AC5 the last prepared record", () => {
  test("US-042-AC5: a finished run records when it ended and what the cache holds: pages, images, size", async () => {
    const two = [IMG("r1"), IMG("r2")];
    const h = harness({ pages: { ...jsonPage(A, slidesBody("A", two)), ...jsonPage(B, TEXT_ONLY_JSON) }, images: { [two[0]]: png(1), [two[1]]: png(2) } });
    await h.run([target("a", A), target("b", B)]);
    const stats = await h.mem.host.cacheStats();
    const record = JSON.parse(h.mem.cacheState()!);
    expect(record.preparedAt).toBe("2026-12-03T10:00:00.000Z");
    expect(record.body).toEqual({ pages: 2, images: 2, bytes: stats.bytes });
    expect(stats.bytes).toBeGreaterThan(0);
  });

  test("US-042-AC5: a cancelled run, a run that saved nothing and a run with no pages leave the record as it was", async () => {
    const h = harness({ pages: { ...jsonPage(A, TEXT_ONLY_JSON), ...jsonPage(B, TEXT_ONLY_JSON) } });
    await h.mem.host.cacheStatePut(JSON.stringify({ pages: 9, images: 9, bytes: 9 }));
    const before = h.mem.cacheState();
    h.stopWhen((p) => p.name === "Page a");
    const cancelled = await h.run([target("a", A), target("b", B)]);
    expect(cancelled.cancelled).toBe(true);
    expect(h.mem.cacheState()).toBe(before);
    const none = harness();
    await none.run([target("a", A)]);
    expect(none.mem.cacheState()).toBeNull();
    const empty = harness();
    await empty.run([]);
    expect(empty.mem.cacheState()).toBeNull();
  });

  test("US-042-AC5: a record that cannot be written is reported as a failed item and the run still ends", async () => {
    const h = harness({ pages: jsonPage(B, TEXT_ONLY_JSON) });
    // The page write passes; the record write is killed.
    h.mem.killNextCacheWrite("state");
    const summary = await h.run([target("b", B)]);
    expect(summary.saved.map((i) => i.url)).toEqual([B]);
    expect(h.mem.cacheState()).toBeNull();
    expect(h.mem.cacheTemps()).toEqual(["state.json.tmp"]);
  });
});
