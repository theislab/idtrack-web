// What stands on a plate in pencil while its field is empty, and the way to have it as one's own (the page of a list, and
// that of two).
import type { ReactNode } from "react";
import { Button } from "../ui";

export function InPencil({ children, take, onTake }: { children: ReactNode; take: string; onTake: () => void }) {
  return (
    <p className="list-form__pencil">
      <span>An example: {children}</span>
      <Button onClick={onTake}>{take}</Button>
    </p>
  );
}
