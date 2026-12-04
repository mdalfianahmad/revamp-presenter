import { useEffect } from "react";
import { useConfigState } from "../config/react";
import { QuitConfirm } from "./QuitConfirm";
import { useUpdates } from "./react";
import { UpdateBanner } from "./UpdateBanner";
import "./updates.css";

/**
 * Area J in the host window (mounted in `ShellApp` under ruling C): the update check at start
 * when `updates.checkOnStart` is true (US-045-AC1; once per window, in the background), the
 * update banner and the quit question (US-047-AC2).
 */
export function LifecycleRuntime() {
  const { store } = useUpdates();
  const checkOnStart = useConfigState().config.updates.checkOnStart;
  useEffect(() => {
    store.start(checkOnStart);
    // Only the value at window start counts; turning the setting on later does not check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);
  return (
    <>
      <UpdateBanner />
      <QuitConfirm />
    </>
  );
}
