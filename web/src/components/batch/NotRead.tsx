// What could not be read for a list: why it waits and when it is asked again, where that is planned.
import type { AnyRequestError } from "../../api/client";
import { nextAskOf } from "../../lib/recovery";
import { Button } from "../ui";
import { AskedAgain } from "../Waits";

export function NotRead({
  what,
  error,
  onRetry,
}: {
  /** What was asked, in the singular: "Its history". */
  what: string;
  error: AnyRequestError;
  onRetry: () => void;
}) {
  const next = nextAskOf(error);
  return (
    <p className="list-opened__became" role="status">
      {next ? (
        <>
          {next.said} {what} is <AskedAgain waiting={next} />.
        </>
      ) : (
        `${what} could not be read now.`
      )}{" "}
      <Button onClick={onRetry}>Try again</Button>
    </p>
  );
}
