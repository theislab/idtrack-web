// The way from a request shown on a page (a sample of the guide, the call behind an answer) to its form in the API's
// reference, filled in with all of it: the address carries the values, and the body goes along by the press.
import { carryBody } from "../../lib/api/carried";
import { referenceHref } from "../../lib/api/places";
import type { ApiRequest } from "../../lib/api/request";
import { Link } from "../ui";

export function ChangeRequest({ request }: { request: ApiRequest }) {
  return (
    <Link
      to={referenceHref(request)}
      onFollow={() => {
        carryBody(request);
      }}
    >
      Change this request
    </Link>
  );
}
