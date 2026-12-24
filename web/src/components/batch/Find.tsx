// The field that finds rows of a long table by their text.
import { useId } from "react";
import { TextInput } from "../ui";

export function Find({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <span className="list-find">
      <label htmlFor={id}>Find</label>
      <TextInput
        id={id}
        type="search"
        value={value}
        enterKeyHint="search"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </span>
  );
}
