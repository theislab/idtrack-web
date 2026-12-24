// The plate of two lists joined (DESIGN.md, "Several lists"): the earlier list at the left under its date, the later at the
// right under its own, and between them the rule of releases, from the one date to the other. Every gene goes over it
// from its name in the one list to its name in the other (lib/join/layout.ts). Lists between which no release lies for
// certain cross without a rule, and the plate says why. What stands in one list alone follows under the pairs.
import { useMemo } from "react";
import { aloneOf, banksOf, bridgeOf, FOLD_FROM, type Fits } from "../../lib/join/bridge";
import { bridgeClaim, joinSentences } from "../../lib/join/caption";
import { headDate, listReading, noRuleWords } from "../../lib/join/dates";
import type { Kinds } from "../../lib/join/layout";
import { SIDES, type JoinPairs } from "../../lib/join/pairs";
import { aloneWords, kindOfList, sizeWords } from "../../lib/join/words";
import { sentenceLine } from "../../lib/list/date";
import { groupedInteger } from "../../lib/numbers";
import { prose } from "../../lib/prose";
import { useReleaseDates } from "../../lib/releaseDatesContext";
import { Plate } from "../figure/Plate";
import { legendOf } from "../life/legendOf";
import { PictureMenu } from "../life/PictureMenu";
import { Expandable } from "../v2/Expandable";
import { Ending } from "../Line";
import { InfoPanel } from "../v2/InfoPanel";
import { BankHead, BridgeRule } from "./BridgeFrame";
import { AlonePart, BridgeRows } from "./BridgeRows";
import { keyOfBridge, pictureOfBridge } from "./pictureOfBridge";
import type { Setting } from "./setting";
import { SettleDates } from "./SettleDates";
import "../../styles/life.css";

export function Bridge({
  joined,
  drawn: only = null,
  fits,
  summary,
  description,
  arriving,
}: Setting & {
  joined: JoinPairs;
  /** The pairs whose lines are drawn (null: all). */
  drawn?: ReadonlySet<string> | null;
  /** The releases each list fits, as the form found them. */
  fits: Fits;
  /** Its answer has just come: the lines grow over once. */
  arriving: boolean;
}) {
  const { dates } = useReleaseDates();
  const banks = useMemo(() => banksOf(summary, description.releases, fits), [summary, description, fits]);
  const bridge = useMemo(() => bridgeOf(joined, banks, only), [joined, banks, only]);
  const kinds = useMemo(
    (): Kinds => ({ a: kindOfList(joined.features.a), b: kindOfList(joined.features.b) }),
    [joined],
  );
  const setting = useMemo((): Setting => ({ description, summary }), [description, summary]);
  const drawn = useMemo(() => ({ joined, banks, bridge, kinds }), [joined, banks, bridge, kinds]);
  // The Key names what the drawing holds, whatever its width.
  const legend = useMemo(() => legendOf(keyOfBridge(drawn, description)), [drawn, description]);
  const picture = useMemo(
    () => pictureOfBridge(drawn, { description, summary, dates }),
    [drawn, description, summary, dates],
  );
  const alone = [banks.left, banks.right]
    .map((side) => aloneOf(joined, side, (feature) => aloneWords(feature, summary.to_release)))
    .filter(({ count }) => count > 0);
  const heads = (
    <div className="bridge__heads">
      {[banks.left, banks.right].map((side) => {
        const { dating } = listReading(summary, side);
        const { words, read } = headDate(banks.at[side], dates, {
          to: summary.to_release,
          last: description.snapshot_release,
        });
        return (
          <BankHead
            key={side}
            letter={side.toUpperCase()}
            size={<span>{sizeWords(joined.features[side])}</span>}
            date={words}
          >
            <p className="bridge-head__read">
              {dating === null ? (
                read
              ) : (
                <Ending text={read}>
                  <InfoPanel about="two-lists-dates" name={`When list ${side.toUpperCase()} was written`}>
                    <p>{sentenceLine(prose(dating))}</p>
                  </InfoPanel>
                </Ending>
              )}
            </p>
          </BankHead>
        );
      })}
    </div>
  );
  const crossing = joined.pairs.length ? (
    <Plate
      className="bridge"
      claim={bridgeClaim(joined, banks)}
      legend={legend}
      info={<InfoPanel about="join-classes" name="What the lines say" />}
      tools={<PictureMenu source={picture} />}
      summary={joinSentences(joined).join(" ")}
      controls={heads}
    >
      <div className="life" data-arriving={arriving || undefined}>
        <BridgeRule description={description} banks={banks} why={banks.releases ? null : noRuleWords(banks)}>
          {(frame) => (
            <BridgeRows
              bridge={bridge}
              banks={banks}
              kinds={kinds}
              exact={joined.exact}
              setting={setting}
              frame={frame}
            />
          )}
        </BridgeRule>
      </div>
    </Plate>
  ) : (
    <div className="bridge bridge--none">{heads}</div>
  );
  return (
    <>
      {crossing}
      {alone.length ? (
        <div className="bridge__alone">
          {alone.map((one) => (
            <Expandable
              key={one.side}
              summary={`Only in list ${one.side.toUpperCase()}`}
              meta={groupedInteger(one.count)}
              open={one.count < FOLD_FROM}
            >
              <SettleDates
                at={SIDES.indexOf(one.side)}
                identifiers={joined.alone[one.side].map((f) => f.query)}
                organism={description.organism}
              />
              <AlonePart alone={one} setting={setting} />
            </Expandable>
          ))}
        </div>
      ) : null}
    </>
  );
}
