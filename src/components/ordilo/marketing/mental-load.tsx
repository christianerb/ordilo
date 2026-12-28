"use client";

import { useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";

const thoughts = [
  "die Sportsachen noch gewaschen werden müssen?",
  "die Kita nächste Woche geschlossen hat?",
  "Oma am Sonntag Geburtstag hat?",
];

export function MentalLoad() {
  const section = useRef<HTMLElement>(null);
  const [finished, setFinished] = useState(false);
  const [paused, setPaused] = useState(false);
  const [run, setRun] = useState(0);
  useMountEffect(() => {
    const node = section.current!;
    if (!window.IntersectionObserver) {
      node.classList.add("in-view");
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        node.classList.toggle("in-view", entry.isIntersecting);
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  });

  return (
    <section
      ref={section}
      className="thoughts mx-auto max-w-[46rem] py-20 text-center md:py-32"
      aria-labelledby="thinking"
    >
      <div
        key={run}
        className={`thought-sequence grid ${paused ? "paused" : ""}`}
      >
        <div className="thought-question col-start-1 row-start-1">
          <h2 id="thinking" className="family-display text-[min(8.7vw,3.6rem)]">
            Wer denkt eigentlich daran, dass …
          </h2>
          <div className="thought-lines family-display mt-3 grid text-[min(8.7vw,3.6rem)]">
            {thoughts.map((text) => (
              <em key={text} className="col-start-1 row-start-1 text-[#487765]">
                {text}
              </em>
            ))}
          </div>
        </div>
        <p
          className="family-display col-start-1 row-start-1 self-center text-[min(11vw,5rem)]"
          onAnimationEnd={() => setFinished(true)}
        >
          Ordilo denkt mit.
        </p>
      </div>
      <button
        type="button"
        aria-label={
          finished
            ? "Gedanken wiederholen"
            : paused
              ? "Gedanken fortsetzen"
              : "Gedanken anhalten"
        }
        className="focus-ring mx-auto mt-5 grid size-11 cursor-pointer place-items-center rounded-full text-[#476c5f] hover:bg-black/5"
        onClick={() => {
          if (finished) {
            setRun(run + 1);
            setFinished(false);
            setPaused(false);
          } else setPaused(!paused);
        }}
      >
        {finished ? (
          <RotateCcw className="size-4" />
        ) : paused ? (
          <Play className="size-4" />
        ) : (
          <Pause className="size-4" />
        )}
      </button>
    </section>
  );
}
