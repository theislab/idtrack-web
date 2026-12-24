/** The option of a radio group that a key leads to from the one chosen: the next with → or ↓, the one before with ← or
 *  ↑, around the ends; undefined where the key moves nothing. */
export function optionByKey<T>(key: string, options: readonly T[], chosen: number): T | undefined {
  const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : key === "ArrowLeft" || key === "ArrowUp" ? -1 : 0;
  return step ? options[(chosen + step + options.length) % options.length] : undefined;
}
