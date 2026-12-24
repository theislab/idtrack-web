// A section of an answer under its drawing: its title in the first columns, its content from the fifth.
import type { ReactNode, Ref } from "react";

export function Section({
  title,
  id,
  info,
  children,
  className = "",
  ref,
}: {
  title: string;
  id: string;
  /** The (i) after the title. */
  info?: ReactNode;
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <section className={`answer-section ${className}`} aria-labelledby={id} ref={ref}>
      <div className="answer-section__head">
        <h2 id={id}>{title}</h2>
        {info}
      </div>
      <div className="answer-section__body">{children}</div>
    </section>
  );
}
