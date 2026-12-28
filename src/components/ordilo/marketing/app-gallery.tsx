"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

export function AppGallery({
  children,
  captions,
}: {
  children: ReactNode;
  captions: string[];
}) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  function move(offset: number) {
    const rail = track.current;
    if (!rail) return;
    rail.scrollTo({ left: (active + offset) * rail.clientWidth });
  }

  return (
    <div
      className="mx-auto w-full max-w-[23rem]"
      role="group"
      aria-label="App-Vorschau"
    >
      <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-1">
        <button
          type="button"
          className="focus-ring flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-black/5 disabled:cursor-default disabled:opacity-20"
          aria-label="Vorherige App-Ansicht"
          disabled={active === 0}
          onClick={() => move(-1)}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div
          ref={track}
          tabIndex={0}
          aria-label="Durch die App-Ansichten blättern"
          role="group"
          className="focus-ring flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-[1.4rem] motion-safe:scroll-smooth [scrollbar-width:none] [&>*]:w-full [&>*]:shrink-0 [&>*]:snap-center"
          onScroll={({ currentTarget: rail }) => {
            const index = Math.max(
              0,
              Math.min(
                captions.length - 1,
                Math.round(rail.scrollLeft / rail.clientWidth),
              ),
            );
            if (index !== active) {
              rail.querySelector("video")?.pause();
              setActive(index);
            }
          }}
        >
          {children}
        </div>
        <button
          type="button"
          className="focus-ring flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-black/5 disabled:cursor-default disabled:opacity-20"
          aria-label="Nächste App-Ansicht"
          disabled={active === captions.length - 1}
          onClick={() => move(1)}
        >
          <ArrowRight className="size-5" aria-hidden="true" />
        </button>
      </div>
      <p
        className="mx-auto mt-4 min-h-10 max-w-64 text-balance text-center text-sm"
        aria-live="polite"
        aria-atomic="true"
      >
        <span className="sr-only">
          {active + 1} von {captions.length}.{" "}
        </span>
        {captions[active]}
      </p>
    </div>
  );
}
