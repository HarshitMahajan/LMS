import { Fragment } from "react";
import { mathParts } from "./speak-math";

/** Renders "3/4" inside a sentence as a stacked fraction. Screen readers get words: "three fourths", "2 and three fourths", "3 to 5". */
export function MathText({ text }: { text: string }) {
  return (
    <>
      {mathParts(text).map((part, i) =>
        part.kind === "text" ? <Fragment key={i}>{part.text}</Fragment> : (
          <Fragment key={i}>
            {part.kind === "fraction" ? (
              <span aria-hidden="true" className="mx-0.5 inline-flex flex-col items-center align-middle text-[0.85em] leading-tight tabular-nums">
                <span className="px-0.5">{part.top}</span>
                <span className="border-t border-current px-0.5">{part.bottom}</span>
              </span>
            ) : <span aria-hidden="true" className="whitespace-nowrap tabular-nums">{part.text}</span>}
            <span className="sr-only">{part.spoken}</span>
          </Fragment>
        ))}
    </>
  );
}
