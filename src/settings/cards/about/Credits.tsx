/**
 * Session 7: the Tanzil credit rows of the About card (US-027). The link opens in the system
 * browser through the bridge, never in the app's own webview. "View notice" shows the bundled
 * notice in full, as stored (set as text, never parsed as HTML).
 */
import { useState, type MouseEvent } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { detailFromError } from "../../../log/errors";
import { useLogger } from "../../../log/react";
import { DATA_FILES, TANZIL_URL } from "../../../quran/files";
import { CREDIT_STRINGS as S } from "./strings";
import "./credits.css";

type Notice = { state: "closed" } | { state: "loading" } | { state: "shown"; text: string } | { state: "error"; message: string };

export function TanzilCredits() {
  const bridge = useHostBridge();
  const logger = useLogger();
  const [notice, setNotice] = useState<Notice>({ state: "closed" });
  const [problem, setProblem] = useState<string | null>(null);

  const openSite = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setProblem(null);
    bridge.openExternal(TANZIL_URL).catch((err: unknown) => setProblem(logger.report("OPEN-URL", detailFromError(err))));
  };
  const toggleNotice = () => {
    if (notice.state === "shown" || notice.state === "error") {
      setNotice({ state: "closed" });
      return;
    }
    setNotice({ state: "loading" });
    bridge
      .readBundled(DATA_FILES.notice)
      .then((bytes) => setNotice({ state: "shown", text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) }))
      .catch((err: unknown) => setNotice({ state: "error", message: logger.report("QURAN-DATA", detailFromError(err)) }));
  };

  return (
    <div className="about-credits" data-credits>
      <p data-credit="text">
        {S.textBefore}
        <a href={TANZIL_URL} onClick={openSite}>
          {S.textLink}
        </a>
        {S.textAfter}
      </p>
      <p data-credit="translation">{S.translation}</p>
      {problem && (
        <span role="alert" className="field-error">
          {problem}
        </span>
      )}
      <button type="button" className="button" aria-expanded={notice.state === "shown"} onClick={toggleNotice}>
        {notice.state === "shown" ? S.hideNotice : S.viewNotice}
      </button>
      {notice.state === "shown" && (
        <pre className="about-credits__notice" aria-label={S.noticeLabel} data-tanzil-notice>
          {notice.text}
        </pre>
      )}
      {notice.state === "error" && (
        <span role="alert" className="field-error">
          {notice.message}
        </span>
      )}
    </div>
  );
}
