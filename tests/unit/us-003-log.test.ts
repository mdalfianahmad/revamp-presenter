import { describe, expect, test } from "vitest";
import { createMemoryBridge } from "../../src/platform/memory";
import { createLogger } from "../../src/log/report";
import { detailFromError, ERROR_SENTENCES, isErrorCode, userMessage, type ErrorCode, type ErrorDetail } from "../../src/log/errors";
import { formatLogLine } from "../../src/log/format";
import { loadConfigStore } from "../../src/config/store";

const FIXED = { now: () => new Date("2026-12-03T10:00:00.000Z") };
const CODES = Object.keys(ERROR_SENTENCES) as ErrorCode[];

describe("US-003 logging and error messages", () => {
  test("US-003-AC1: every error in the catalogue is a plain sentence plus a short code in the Error format", () => {
    expect(CODES.length).toBeGreaterThan(0);
    for (const code of CODES) {
      const message = userMessage(code);
      expect(message, code).toMatch(/^[A-Za-z][^]*\. Code [A-Z]+(-[A-Z0-9]+)+\.$/);
      expect(message.endsWith(` Code ${code}.`)).toBe(true);
      expect(ERROR_SENTENCES[code].length).toBeGreaterThan(5);
    }
  });

  test("US-003-AC1: the three messages the PRD spells out are exact", () => {
    expect(userMessage("CONFIG-CORRUPT")).toBe("Settings file was damaged and has been reset. Code CONFIG-CORRUPT.");
    expect(userMessage("CONFIG-NEWER")).toBe("Settings were made by a newer version. Code CONFIG-NEWER.");
    expect(userMessage("NAV-TYPE")).toBe("Unsupported item. Code NAV-TYPE.");
  });

  test("US-003-AC1: a string that is not a catalogue code is not an error code", () => {
    expect(isErrorCode("NOT-A-CODE")).toBe(false);
    expect(isErrorCode("toString")).toBe(false);
    expect(isErrorCode("NAV-TYPE")).toBe(true);
  });

  test("US-003-AC1: reporting returns the same sentence-and-code message that the host shows", () => {
    const mem = createMemoryBridge();
    const logger = createLogger(mem.host, FIXED);
    expect(logger.report("NAV-TYPE")).toBe("Unsupported item. Code NAV-TYPE.");
  });

  test("US-003-AC2: each shown error writes one log line with timestamp, code and technical detail", async () => {
    const mem = createMemoryBridge();
    const logger = createLogger(mem.host, FIXED);
    const osFailure = new Error("CONFIG-SAVE: No space left on device (os error 28)");
    logger.report("CONFIG-SAVE", { url: "https://example.test/a", status: 503, ...detailFromError(osFailure) });
    await Promise.resolve();
    expect(mem.logLines()).toEqual([
      "2026-12-03T10:00:00.000Z CONFIG-SAVE url=https://example.test/a status=503 cause=CONFIG-SAVE os=28 bytes=50",
    ]);
    logger.report("NAV-TYPE");
    await Promise.resolve();
    expect(mem.logLines()).toHaveLength(2);
    expect(mem.logLines()[1]).toBe("2026-12-03T10:00:00.000Z NAV-TYPE");
  });

  test("US-003-AC2: a log line is one line: a URL with a line break or a space is dropped", () => {
    const line = formatLogLine(FIXED.now(), "CONFIG-SAVE", { url: "https://example.test/a\nb c", status: 500 });
    expect(line).toBe("2026-12-03T10:00:00.000Z CONFIG-SAVE status=500");
    expect(line).not.toMatch(/[\r\n\t]/);
  });

  test("US-003-AC2: a failing log write never throws into the caller or hides the message", async () => {
    const failing = { logAppend: () => Promise.reject(new Error("disk full")) };
    const logger = createLogger(failing, FIXED);
    let message = "";
    expect(() => (message = logger.report("NAV-TYPE"))).not.toThrow();
    expect(message).toBe("Unsupported item. Code NAV-TYPE.");
    // The rejected write is handled: no unhandled rejection reaches the caller.
    await new Promise((r) => setTimeout(r, 0));
  });

  // US-003-AC4: content (PDF text, page HTML, verse text) cannot reach a log line. The log API
  // takes metadata only; a caught error contributes its code prefix, OS error number and byte
  // length, never its message.
  const PDF_TEXT = "%PDF-1.7 Week 3: Patience in hardship. Lesson notes for the class follow.";
  const PAGE_HTML = "<!DOCTYPE html><html><body><h1>Opening dua</h1><p>Recite together</p></body></html>";
  const VERSE = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

  /** No run of 4 characters from `content` (other than spaces) appears in `line`: not even a prefix. */
  function expectNoPieceOf(line: string, content: string, what: string) {
    const chars = Array.from(content);
    for (let i = 0; i + 4 <= chars.length; i++) {
      const piece = chars.slice(i, i + 4).join("");
      if (piece.trim().length < 4) continue;
      expect(line.includes(piece), `${what}: "${piece}" in ${line}`).toBe(false);
    }
  }

  async function logOneError(code: ErrorCode, error: Error, extra: ErrorDetail = {}) {
    const mem = createMemoryBridge();
    const logger = createLogger(mem.host, FIXED);
    logger.report(code, { ...extra, ...detailFromError(error) });
    await Promise.resolve();
    expect(mem.logLines()).toHaveLength(1);
    return mem.logLines()[0];
  }

  test("US-003-AC4: a log line built from an error carrying PDF text holds none of that text, only the code and metadata", async () => {
    const error = new Error(`CONFIG-SAVE: cannot parse ${PDF_TEXT} (os error 5)`);
    const line = await logOneError("CONFIG-SAVE", error, { url: "https://www.revamp.sg/remind.pdf", status: 200 });
    expectNoPieceOf(line, PDF_TEXT, "PDF text");
    expect(line).toBe(
      "2026-12-03T10:00:00.000Z CONFIG-SAVE url=https://www.revamp.sg/remind.pdf status=200 cause=CONFIG-SAVE os=5 bytes=112",
    );
  });

  test("US-003-AC4: a log line built from an error carrying page HTML holds none of that HTML, only the code and metadata", async () => {
    const error = new Error(`unexpected page ${PAGE_HTML}`);
    const line = await logOneError("CONFIG-READ", error, { url: "https://www.revamp.sg/doa-before-studying", status: 404 });
    expectNoPieceOf(line, PAGE_HTML, "page HTML");
    expect(line).toBe(
      "2026-12-03T10:00:00.000Z CONFIG-READ url=https://www.revamp.sg/doa-before-studying status=404 bytes=99",
    );
  });

  test("US-003-AC4: a log line built from an error carrying Arabic verse text holds none of that text, only the code and metadata", async () => {
    const error = new Error(`LOG-OPEN: ${VERSE} (os error 2)`);
    const line = await logOneError("LOG-OPEN", error);
    expectNoPieceOf(line, VERSE, "verse text");
    expect(line).toBe("2026-12-03T10:00:00.000Z LOG-OPEN cause=LOG-OPEN os=2 bytes=96");
  });

  test("US-003-AC4: content put straight into a detail field is dropped, never written", async () => {
    const mem = createMemoryBridge();
    const logger = createLogger(mem.host, FIXED);
    const misuse = {
      url: PAGE_HTML,
      status: VERSE,
      cause: PDF_TEXT,
      os: PDF_TEXT,
      bytes: VERSE,
      kind: PAGE_HTML,
      version: PDF_TEXT,
      index: VERSE,
      node: VERSE,
      note: PDF_TEXT,
      osError: PDF_TEXT,
    } as unknown as ErrorDetail;
    logger.report("CONFIG-SAVE", misuse);
    // A URL holding Arabic, and a node id holding markup, are dropped too.
    logger.report("NAV-TYPE", { url: `https://www.revamp.sg/${VERSE}`, node: "<b>x</b>", kind: "unknown-type" });
    await Promise.resolve();
    expect(mem.logLines()).toEqual([
      "2026-12-03T10:00:00.000Z CONFIG-SAVE",
      "2026-12-03T10:00:00.000Z NAV-TYPE kind=unknown-type",
    ]);
    // The detail type has no free-text field.
    // @ts-expect-error "note" is not a field of ErrorDetail
    const noNote: ErrorDetail = { note: "free text" };
    expect(formatLogLine(FIXED.now(), "NAV-TYPE", noNote)).toBe("2026-12-03T10:00:00.000Z NAV-TYPE");
  });

  test("US-003-AC4: a config save that fails with PDF text, page HTML and verse text in the error logs none of it", async () => {
    const mem = createMemoryBridge();
    const logger = createLogger(mem.host, FIXED);
    const failing = {
      ...mem.host,
      configSave: () => Promise.reject(new Error(`CONFIG-SAVE: ${PDF_TEXT} ${PAGE_HTML} ${VERSE} (os error 28)`)),
    };
    const store = await loadConfigStore(failing, logger);
    expect(store.getState().noticeMessage).toBe("Settings could not be saved. Code CONFIG-SAVE.");
    await Promise.resolve();
    const lines = mem.logLines();
    expect(lines).toHaveLength(1);
    expectNoPieceOf(lines[0], PDF_TEXT, "PDF text");
    expectNoPieceOf(lines[0], PAGE_HTML, "page HTML");
    expectNoPieceOf(lines[0], VERSE, "verse text");
    expect(lines[0]).toMatch(/^2026-12-03T10:00:00\.000Z CONFIG-SAVE cause=CONFIG-SAVE os=28 bytes=\d+$/);
  });
});
