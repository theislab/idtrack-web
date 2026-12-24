// IDTrack's version as the server that answers says it, for a picture's line of source (null: not known now).
import { api } from "../api/client";

export const idtrackVersion = (): Promise<string | null> =>
  api.version().then(
    (answer) => answer.data.idtrack_version,
    () => null,
  );
