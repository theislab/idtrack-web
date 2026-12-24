// What a keyboard and a screen reader meet before a drawing whose marks are many: the press that gives the same as
// tables. It is seen while a keyboard is on it, over the plate's corner, so that nothing moves (figure.css).
import { Button } from "../ui";

export function FirstStop({ children, onPress }: { children: string; onPress: () => void }) {
  return (
    <Button className="first-stop" onClick={onPress}>
      {children}
    </Button>
  );
}
