/**
 * Settings card "Tablet displays" (US-053, US-056-AC3, AC4, US-057). The switch, the port and the
 * name save their `remote` keys; `TabletRuntime` applies the saved setting to the server. While the
 * server runs the card lists the name address first, then one number address per network, the
 * number of tablets connected and a QR code of the chosen address. It is part of Settings, which
 * only the host window shows: nothing here is sent to the audience or a tablet, except the QR code
 * with its address when "Show on screen" is pressed (S29-qr): sent through the normal Send as an
 * `image`, so Stop, Black and the next Send take it off like any live content.
 */
import { useState } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../../../config/react";
import { usePresenting } from "../../../presenting/PresentingProvider";
import { systemScheduler, type Scheduler } from "../../../displays/scheduler";
import { fillMessage } from "../../../slides/strings";
import { EditableField } from "../resources/EditableField";
import { addressList, statusMessage } from "./addresses";
import { TABLETS_CARD } from "./limits";
import { QrCode } from "./QrCode";
import { qrScreenPng } from "./qrImage";
import { parseName, parsePort } from "./rules";
import { useRemoteStatus } from "./status";
import { TABLETS_CARD_STRINGS as S } from "./strings";
import "./tablets.css";

export function TabletsCard({ scheduler = systemScheduler }: { scheduler?: Scheduler }) {
  const bridge = useHostBridge();
  const store = useConfigStore();
  const { config, readOnly } = useConfigState();
  const status = useRemoteStatus(bridge, { scheduler, ms: TABLETS_CARD.refreshMs });
  const [picked, setPicked] = useState<string | null>(null);
  const { send } = usePresenting();
  const [sendProblem, setSendProblem] = useState<string | null>(null);

  const remote = config.remote;
  const list = addressList(status);
  const shown = list.find((a) => a.url === picked) ?? list[0] ?? null;
  const problem = statusMessage(status);
  const running = status?.running === true;

  return (
    <div className="card tablets-card" data-card="tablets">
      <h2>{S.title}</h2>
      <label className="display-card__check">
        <input
          type="checkbox"
          data-field="remote-enabled"
          checked={remote.enabled}
          disabled={readOnly}
          onChange={(e) => {
            const next = e.target.checked;
            void store.update((c) => {
              c.remote.enabled = next;
            });
          }}
        />
        {S.enabled}
      </label>
      <div className="tablets-card__fields">
        <label className="display-card__label">
          {S.port}
          <EditableField
            field="remote-port"
            name={S.port}
            value={String(remote.port)}
            readOnly={readOnly}
            validate={(draft) => (parsePort(draft) === null ? S.portInvalid : null)}
            onCommit={(draft) => {
              const port = parsePort(draft);
              if (port === null) return;
              void store.update((c) => {
                c.remote.port = port;
              });
            }}
          />
        </label>
        <label className="display-card__label">
          {S.name}
          <EditableField
            field="remote-name"
            name={S.name}
            value={remote.name}
            readOnly={readOnly}
            validate={(draft) => (parseName(draft) === null ? S.nameInvalid : null)}
            onCommit={(draft) => {
              const name = parseName(draft);
              if (name === null) return;
              void store.update((c) => {
                c.remote.name = name;
              });
            }}
          />
        </label>
      </div>
      {!remote.enabled && <p className="tablets-card__note">{S.off}</p>}
      {remote.enabled && status === null && <p className="tablets-card__note">{S.starting}</p>}
      {remote.enabled && problem && (
        <p role="alert" className="field-error tablets-card__message" data-remote-message>
          {problem}
        </p>
      )}
      {running && list.length > 0 && (
        <div className="tablets-card__live">
          <div className="tablets-card__list">
            <span className="display-card__label">{S.addresses}</span>
            <ul className="tablets-card__addresses">
              {list.map((a) => {
                const on = a.url === shown?.url;
                return (
                  <li
                    key={a.url}
                    data-address={a.url}
                    data-address-kind={a.kind}
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    className={`tablets-card__address${on ? " tablets-card__address--on" : ""}`}
                    onClick={() => setPicked(a.url)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setPicked(a.url);
                      }
                    }}
                  >
                    <span className="tablets-card__url" data-address-url data-selectable="">
                      {a.url}
                    </span>
                    {a.kind === "name" && (
                      <span className="tablets-card__tag" data-address-save>
                        {S.saveThisOne}
                      </span>
                    )}
                    {on && (
                      <span className="tablets-card__tag tablets-card__tag--shown" data-address-shown>
                        {S.shownInCode}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <span className="tablets-card__clients" data-remote-clients>
              {status!.clients === 1 ? S.connected.one : fillMessage(S.connected.other, { n: status!.clients })}
            </span>
          </div>
          {shown && (
            <figure className="tablets-card__code">
              <QrCode text={shown.url} />
              <figcaption>{S.qrCaption}</figcaption>
              <button
                type="button"
                className="button tablets-card__show"
                data-qr-show
                onClick={() => setSendProblem(send({ kind: "image", payload: { png: qrScreenPng(shown.url) }, title: S.shownTitle }))}
              >
                {S.showOnScreen}
              </button>
              {sendProblem && (
                <p role="alert" className="field-error" data-qr-show-problem>
                  {sendProblem}
                </p>
              )}
            </figure>
          )}
        </div>
      )}
    </div>
  );
}
