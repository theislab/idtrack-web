// The lists converted before, which this browser keeps: each opens as it was left, with the genes chosen in its ties, and
// can be forgotten.
import { listHref } from "../../lib/list/setting";
import { forget, forgetAll, useKeptLists } from "../../lib/list/keep";
import { keptWords } from "../../lib/list/keptWords";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { Button, Link } from "../ui";

export function EarlierLists() {
  const kept = useKeptLists();
  const { dates } = useReleaseDates();
  if (!kept.length) return null;
  return (
    <section className="list-kept" aria-labelledby="earlier-lists">
      <h2 className="list-kept__title" id="earlier-lists">
        Earlier lists
      </h2>
      <ul className="list-kept__lists">
        {kept.map((one) => {
          const name = one.name ?? one.first.join(", ");
          return (
            <li key={one.id}>
              <Link to={listHref(one.organism, one.id)} className="list-kept__name">
                <bdi>{name}</bdi>
              </Link>
              <span className="list-kept__words">{keptWords(one, dates)}</span>
              <Button
                className="list-kept__forget"
                aria-label={`Forget ${name}`}
                onClick={() => {
                  void forget(one.id);
                }}
              >
                Forget
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="list-kept__where">
        Kept in this browser alone, the last twenty, until you forget them or the browser clears its storage.{" "}
        {kept.length > 1 ? (
          <Button
            onClick={() => {
              void forgetAll();
            }}
          >
            Forget all
          </Button>
        ) : null}
      </p>
    </section>
  );
}
