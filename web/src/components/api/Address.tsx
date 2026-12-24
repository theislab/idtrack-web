// The head of the API's page: the address every request begins with, and the texts that describe the API to a program.
import { API_BASE } from "../../api/client";
import { CopyButton } from "../ui";
import "../../styles/api.css";

export function ApiAddress() {
  const address = window.location.origin + API_BASE;
  return (
    <div className="api-address">
      <p className="api-address__base">
        <code className="mono">{address}</code>
        <CopyButton text={address} what="the API’s address" />
      </p>
      <p className="api-address__texts">
        For programs: <a href={`${API_BASE}/openapi.json`}>OpenAPI document</a>, <a href="/llms.txt">llms.txt</a>,{" "}
        <a href="/llms-full.txt">llms-full.txt</a>
      </p>
    </div>
  );
}
