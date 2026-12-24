// The lists of a choice with a field over them (components/v2/Picker.tsx): its options in groups, and the ones that hold
// what is typed.

export interface PickOption {
  /** What the choice sets. */
  value: string;
  /** The option as it reads. */
  label: string;
  /** The label is data (a release, a database's own name), set in the monospaced face. */
  mono?: boolean;
  /** What it means or gives, in a few words. */
  detail?: string;
  /** What else finds it when typed (a month's whole name). */
  also?: string;
}

export interface PickGroup {
  /** The group's name over it; none for a group of one or two that speak for themselves. */
  title?: string;
  options: readonly PickOption[];
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");

/** Whether an option holds every word typed, each at the start of one of its words. */
function holds(option: PickOption, typed: readonly string[]): boolean {
  const words = plain(`${option.label} ${option.detail ?? ""} ${option.also ?? ""}`).split(" ");
  return typed.every((t) => words.some((w) => w.startsWith(t)));
}

/** The groups with the options that hold what is typed (every option where nothing is); a group left empty goes. An
 *  option that stands in two groups is found once, in its first. */
export function filterGroups(groups: readonly PickGroup[], typed: string): PickGroup[] {
  const words = plain(typed).split(" ").filter(Boolean);
  if (!words.length) return [...groups];
  const seen = new Set<string>();
  return groups
    .map((group) => ({
      ...group,
      options: group.options.filter((option) => {
        if (seen.has(option.value) || !holds(option, words)) return false;
        seen.add(option.value);
        return true;
      }),
    }))
    .filter((group) => group.options.length);
}
