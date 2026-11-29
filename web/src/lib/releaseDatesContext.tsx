// The months of Ensembl's releases for every view: read once per page load (`/releases`, which the server also writes
// into the page it sends) and shared. While they load, and where they could not be read, every view writes release
// numbers alone: a date is never a placeholder and never moves what is drawn.
import { createContext, use, useMemo, type ReactNode } from "react";
import { api } from "../api/client";
import { datesOf, NO_DATES, type ReleaseDates } from "./releaseDates";
import { useRequest } from "./useRequest";

export interface ReleaseDatesValue {
  state: "loading" | "done" | "failed";
  /** The dates by release: every release the api dates once done, none before or after a failure. */
  dates: ReleaseDates;
}

const LOADING: ReleaseDatesValue = { state: "loading", dates: NO_DATES };
const FAILED: ReleaseDatesValue = { state: "failed", dates: NO_DATES };

export const ReleaseDatesContext = createContext<ReleaseDatesValue>(LOADING);

export function ReleaseDatesProvider({ children }: { children: ReactNode }) {
  const asked = useRequest("releases", (signal, fresh) => api.releases({ signal, fresh }));
  const value = useMemo<ReleaseDatesValue>(() => {
    if (asked.state === "done") return { state: "done", dates: datesOf(asked.answer.data) };
    return asked.state === "failed" ? FAILED : LOADING;
  }, [asked]);
  return <ReleaseDatesContext value={value}>{children}</ReleaseDatesContext>;
}

/** The dates of Ensembl's releases and whether they are read. */
export function useReleaseDates(): ReleaseDatesValue {
  return use(ReleaseDatesContext);
}
