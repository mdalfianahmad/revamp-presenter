/**
 * Host window entry (index.html). Minimal shell: renders the Home route.
 * Session 2 mounts the app shell (rail, top bar, route outlet) here.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { findRoute, HOME_ROUTE_ID } from "../app/routes";
import "../styles/index.css";

/** Shown until session 2 registers the real Home route. */
const HOME_PLACEHOLDER_HEADING = "Home";

export function HostApp() {
  const Home = findRoute(HOME_ROUTE_ID)?.component;
  return (
    <main data-route={HOME_ROUTE_ID}>{Home ? <Home /> : <h1>{HOME_PLACEHOLDER_HEADING}</h1>}</main>
  );
}

const el = document.getElementById("root");
if (el) {
  createRoot(el).render(
    <StrictMode>
      <HostApp />
    </StrictMode>,
  );
}
