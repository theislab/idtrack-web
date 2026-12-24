// The page of an address that names an organism the server does not hold (lib/notHeld.ts), whichever page it asks for:
// what is not here, why nothing was looked up, and the same question asked of the data in view. The address stays as it
// was given, so that a link can be read and corrected.
import { useEffect } from "react";
import { plainOf } from "../lib/examples";
import { geneHref } from "../lib/genePage";
import { notHeldTitle, organismMeant } from "../lib/notHeld";
import { carried } from "../lib/organismChoice";
import { useOrganisms } from "../lib/organisms";
import { ensemblSpecies, spoken } from "../lib/otherOrganism";
import { href, useLocation } from "../lib/router";
import { routeOf } from "../lib/routes";
import { setTitleDetail } from "../lib/title";
import { NotFoundFigure } from "./NotFound";
import { Link, Mono } from "./ui";
import "../styles/answer.css";

export function OrganismNotHeld({ asked }: { asked: string }) {
  const { current, organisms } = useOrganisms();
  const { path, search } = useLocation();
  useEffect(() => {
    setTitleDetail("Not found");
    return () => {
      setTitleDetail(null);
    };
  }, []);
  if (!current) return null;
  const route = routeOf(path);
  const page = route.page === "organism" || route.page === "gene";
  const text = route.page === "gene" ? route.gene : (search.get("id") ?? search.get("name") ?? "").trim();
  // An Ensembl ID says which organism it is of: another organism's data holds none of it.
  const species = ensemblSpecies(text);
  const lookedUp = (organism: string) =>
    text !== "" && (species === null || species === ensemblSpecies(plainOf(organism)?.gene ?? ""));
  const hrefIn = (organism: string) => {
    if (route.page === "gene" && lookedUp(organism)) return geneHref(organism, route.gene);
    if (page) return `/organisms/${encodeURIComponent(organism)}`;
    const graph = organisms.find((o) => o.organism === organism) ?? current;
    const { id, name, ...kept } = carried(search, graph).kept;
    return href(path, { organism, ...(lookedUp(organism) ? { id, name } : {}), ...kept });
  };
  const here = spoken(current.organism);
  const others = organisms.filter((o) => o.organism !== current.organism);
  return (
    <div className="page page--not-held">
      <header className="page-head">
        <h1>{notHeldTitle(asked)}</h1>
        <p className="lede">
          {text ? (
            <>
              The link asks for <bdi>{text}</bdi>.{" "}
              {lookedUp(current.organism)
                ? `The ${here} data can only answer with a ${here} gene.`
                : `The ${here} data has no such ID.`}
            </>
          ) : (
            `${organismMeant(asked) === null ? "This site" : "It"} has ${here} data.`
          )}
        </p>
      </header>
      <div className="ways">
        <ul className="ways__list">
          <li>
            <Link className="button button--secondary" to={hrefIn(current.organism)}>
              {lookedUp(current.organism) && route.page !== "organism" ? (
                <span>
                  Look up <Mono>{text}</Mono> in the {here} data
                </span>
              ) : (
                `Go on with the ${here} data`
              )}
            </Link>
          </li>
        </ul>
        {others.length ? (
          <p className="muted">
            Also here:{" "}
            {others.map((o, i) => (
              <span key={o.organism}>
                {i ? ", " : ""}
                <Link to={hrefIn(o.organism)}>{spoken(o.organism)}</Link>
              </span>
            ))}
            .
          </p>
        ) : null}
      </div>
      {page ? <NotFoundFigure /> : null}
    </div>
  );
}
