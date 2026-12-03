import { describe, expect, test } from "vitest";
import { createMemoryBridge } from "../../src/platform/memory";
import { createLogger } from "../../src/log/report";
import { ERROR_SENTENCES, isErrorCode, userMessage, type ErrorCode } from "../../src/log/errors";
import { formatLogLine, LOG_FIELD_LIMIT, LOG_URL_LIMIT, OMITTED } from "../../src/log/format";

const FIXED = { now: () => new Date("2026-12-03T10:00:00.000Z") };
const CODES = Object.keys(ERROR_SENTENCES) as ErrorCode[];

describe("US-003 logging and error messages", () => {
  test("US-003-AC1: every error in the catalogue is a plain sentence plus a short code in the Error format", () => {
    expect(CODES.length).toBeGreaterThan(0);
    for (const code of CODES) {
      const message = userMessage(code);
      expect(message, code).toMatch(/^[A-Z][^]*\. Code [A-Z]+(-[A-Z0-9]+)+\.$/);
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
    logger.report("CONFIG-SAVE", { url: "https://example.test/a", status: 503, osError: "No space left on device" });
    await Promise.resolve();
    expect(mem.logLines()).toEqual([
      "2026-12-03T10:00:00.000Z CONFIG-SAVE url=https://example.test/a status=503 os=No space left on device",
    ]);
    logger.report("NAV-TYPE");
    await Promise.resolve();
    expect(mem.logLines()).toHaveLength(2);
    expect(mem.logLines()[1]).toBe("2026-12-03T10:00:00.000Z NAV-TYPE");
  });

  test("US-003-AC2: a log line is one line even when the detail has line breaks", () => {
    const line = formatLogLine(FIXED.now(), "CONFIG-SAVE", { osError: "first\nsecond\r\nthird\tfourth" });
    expect(line).toBe("2026-12-03T10:00:00.000Z CONFIG-SAVE os=first second  third fourth");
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

  test("US-003-AC4: page HTML in the detail is never written to the log", async () => {
    const mem = createMemoryBridge();
    const logger = createLogger(mem.host, FIXED);
    const html = "<html><body><h1>Doa before class</h1><p>secret page text</p></body></html>";
    logger.report("CONFIG-SAVE", { note: html, osError: html, url: "https://example.test/x" });
    await Promise.resolve();
    expect(mem.logLines()).toEqual([
      "2026-12-03T10:00:00.000Z CONFIG-SAVE url=https://example.test/x os=[content omitted] note=[content omitted]",
    ]);
    const text = mem.logLines().join("\n");
    expect(text).not.toContain("<html>");
    expect(text).not.toContain("secret page text");
  });

  test("US-003-AC4: Arabic verse text in the detail is never written to the log", async () => {
    const mem = createMemoryBridge();
    const logger = createLogger(mem.host, FIXED);
    const verse = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
    logger.report("CONFIG-SAVE", { note: `failed near ${verse}` });
    await Promise.resolve();
    // One line is still written for the error, with the detail replaced, not dropped.
    expect(mem.logLines()).toEqual([`2026-12-03T10:00:00.000Z CONFIG-SAVE note=${OMITTED}`]);
    expect(OMITTED).toBe("[content omitted]");
    expect(mem.logLines()[0]).not.toContain("بِسْمِ");
  });

  test("US-003-AC4: a long detail (for example PDF bytes read as text) is cut to a short bound", () => {
    const pdf = "%PDF-1.7 ".repeat(5000);
    const line = formatLogLine(FIXED.now(), "CONFIG-SAVE", { note: pdf, url: `https://example.test/${"a".repeat(5000)}` });
    expect(LOG_FIELD_LIMIT).toBe(200);
    expect(LOG_URL_LIMIT).toBe(300);
    const note = line.slice(line.indexOf(" note=") + " note=".length);
    expect(note).toBe(`${pdf.slice(0, LOG_FIELD_LIMIT)}...`);
    const url = line.slice(line.indexOf(" url=") + " url=".length, line.indexOf(" note="));
    expect(url).toHaveLength(LOG_URL_LIMIT + 3);
    expect(line.startsWith("2026-12-03T10:00:00.000Z CONFIG-SAVE url=https://example.test/")).toBe(true);
    expect(line.length).toBeLessThan(LOG_FIELD_LIMIT + LOG_URL_LIMIT + 60);
  });

  test("US-003-AC4: plain technical detail with a less-than sign that is not markup is kept", () => {
    const line = formatLogLine(FIXED.now(), "CONFIG-SAVE", { note: "size 3 < limit 5" });
    expect(line).toContain("size 3 < limit 5");
  });
});
