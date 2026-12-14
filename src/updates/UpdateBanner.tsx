import { usePresenting } from "../presenting/PresentingProvider";
import { useUpdates } from "./react";
import { UPDATE_STRINGS as S } from "./strings";

/**
 * The one-line update banner at the top of the host window (UI-D11, US-045-AC2). Host only: it
 * reads presenting state and never publishes (US-045-AC5). "Install and restart" is shown only
 * where the app installs updates (Windows and macOS, as the bridge says; US-046-AC7) and is
 * disabled while the audience is live or black (US-046-AC1).
 */
export function UpdateBanner() {
  const { store, state } = useUpdates();
  const { state: presenting } = usePresenting();
  if (!state.available || state.dismissed) return null;
  const busy = presenting.audience !== "idle";
  const install = state.install;
  const working = install.phase === "downloading" || install.phase === "installing";
  return (
    <div className="update-banner" role="region" aria-label={S.bannerLabel} data-update-banner>
      <span className="update-banner__text">{S.available(state.available)}</span>
      {install.phase === "downloading" && (
        <span className="update-banner__progress" data-update-progress>
          {S.downloading(install.percent)}
          <progress max={100} value={install.percent ?? undefined} />
        </span>
      )}
      {install.phase === "installing" && <span className="update-banner__progress">{S.installing}</span>}
      {install.phase === "failed" && (
        <span role="alert" className="update-banner__error" data-update-error>
          {install.message}
        </span>
      )}
      <span className="update-banner__spacer" />
      {state.canInstall && busy && <span className="update-banner__hint" data-update-hint>{S.stopToUpdate}</span>}
      {state.canInstall && (
        <button type="button" className="button update-banner__install" disabled={busy || working} onClick={() => void store.install(presenting.audience)}>
          {S.install}
        </button>
      )}
      <button type="button" className="button" disabled={working} onClick={() => store.later()}>
        {S.later}
      </button>
    </div>
  );
}
