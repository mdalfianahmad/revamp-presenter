import { useConfigState } from "../config/react";
import { isMenu } from "../config/schema";
import { viewAttrs } from "./attrs";
import { LOGO_BLEND_CLASS, PROGRAMME_LOGOS, PROGRAMME_ORDER } from "./logos";
import { NAV_STRINGS } from "./strings";
import { useNav } from "./NavProvider";
import "./nav.css";

/** Home: three logo buttons (US-007, UI-D1). Programme names come from config. */
export function Home() {
  const { config } = useConfigState();
  const nav = useNav();
  const programmes = PROGRAMME_ORDER.map((programme) => ({
    programme,
    node: config.resources.children.find((n) => isMenu(n) && n.programme === programme),
  }));

  return (
    <section className="home" {...viewAttrs(nav.current)}>
      <div>
        <div className="home__eyebrow">{NAV_STRINGS.homeEyebrow}</div>
        <h1 className="home__heading">
          {NAV_STRINGS.homeHeadingBefore} <em>{NAV_STRINGS.homeHeadingEmphasis}</em>
        </h1>
      </div>
      <div className="home__tiles">
        {programmes.map(({ node, programme }) =>
          node ? (
            <button
              key={node.id}
              type="button"
              className="logo-tile"
              data-programme={programme}
              data-node-id={node.id}
              onClick={() => nav.open(node)}
            >
              <span className="logo-tile__plate">
                <img className={LOGO_BLEND_CLASS} src={PROGRAMME_LOGOS[programme]} alt="" draggable={false} />
              </span>
              <span className="logo-tile__name">{node.label}</span>
            </button>
          ) : null,
        )}
      </div>
    </section>
  );
}
