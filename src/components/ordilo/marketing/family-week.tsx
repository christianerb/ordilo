"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCheck, RotateCcw } from "lucide-react";
import Image from "next/image";
import { familyWeek } from "@/lib/whatsapp/week";

export function FamilyWeek() {
  const [index, setIndex] = useState(0);
  const [animals, setAnimals] = useState(true);
  const week = familyWeek(animals);
  const { day, time, art, message, reply, next } = week[index];
  const last = index === week.length - 1;

  function choose(value: boolean) {
    setAnimals(value);
    setIndex(3);
  }

  return (
    <div className="mx-auto grid max-w-4xl items-center gap-5 py-9 md:grid-cols-[.9fr_1.1fr] md:gap-10 md:py-16">
      <div className="text-center">
        <h2
          id="whatsapp-heading"
          className="family-display text-[min(9.6vw,3.2rem)]"
        >
          Eine Woche <em>mit Ordilo.</em>
        </h2>
        <div
          key={art}
          className="story-picture relative mx-auto mt-3 size-32 mix-blend-multiply md:mt-6 md:size-60"
        >
          <Image
            src={`/ordilo-${art}.webp`}
            alt=""
            width={300}
            height={300}
            sizes="(min-width:768px) 240px, 128px"
            className="size-full object-contain"
          />
          {art === "regen" && (
            <span className="story-eyelid" aria-hidden="true" />
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-[25rem]">
        <div className="mb-3 flex items-center justify-between border-b border-[#153e35]/15 pb-2 text-[#153e35]">
          <strong className="font-semibold">
            {day} · {time}
          </strong>
          <div className="flex gap-1" aria-hidden="true">
            {week.map((entry, i) => (
              <span
                key={entry.day}
                className={`h-1 w-5 rounded-full ${i <= index ? "bg-[#34725c]" : "bg-[#153e35]/15"}`}
              />
            ))}
          </div>
        </div>
        <div aria-live="polite" aria-atomic="true" className="min-h-[15.5rem]">
          <div
            key={day}
            className="space-y-3 text-[16px] leading-[1.42] text-[#173c32]"
          >
            <span className="sr-only">
              {day}, {time}
            </span>
            {message && (
              <div className="story-out ml-auto w-fit max-w-[90%] rounded-[1.25rem] rounded-tr-sm bg-[#d7f0cc] p-3.5">
                <span className="sr-only">Mias Papa</span>
                {index === 0 && (
                  <div className="story-letter mb-2 flex items-center gap-3 rounded-xl bg-[#fefff8] p-2.5">
                    <svg
                      viewBox="0 0 42 46"
                      className="w-9 shrink-0"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path d="M5 2h30v42H5z" fill="#fff5df" stroke="#dac49c" />
                      <path
                        d="m20 6-7 12h14zM20 17v6"
                        stroke="#307060"
                        strokeWidth="2"
                        fill="#75b695"
                      />
                      <path
                        d="M11 28h17m-17 5h19m-19 5h11"
                        stroke="#b09b75"
                        strokeWidth="1.5"
                      />
                    </svg>
                    <span className="text-sm">
                      <strong className="block font-semibold">
                        Waldtag der Klasse 2b
                      </strong>
                      Rückgabe bis Mittwoch
                    </span>
                  </div>
                )}
                {message}
                {index === 3 && (
                  <span className="sr-only">
                    {" "}
                    Mia mag {animals ? "Tiere" : "Sterne"}.
                  </span>
                )}
                <CheckCheck
                  className="ml-1 inline size-4 text-[#337b82]"
                  aria-hidden="true"
                />
              </div>
            )}
            <div className="story-in mr-auto w-fit max-w-[90%] rounded-[1.25rem] rounded-tl-sm bg-white p-3.5 shadow-[0_1px_3px_#153e3510]">
              <strong className="mb-1 block text-sm font-semibold text-[#30735c]">
                Ordilo
              </strong>
              {reply}
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-center gap-2">
          {index > 0 && (
            <button
              className="focus-ring grid size-12 cursor-pointer place-items-center rounded-full text-[#153e35] hover:bg-black/5"
              aria-label="Zum vorherigen Tag"
              onClick={() => setIndex(index - 1)}
            >
              <ArrowLeft className="size-5" />
            </button>
          )}
          {index === 2 ? (
            <>
              <button
                type="button"
                className="family-action cursor-pointer"
                onClick={() => choose(true)}
              >
                Tiere
              </button>
              <button
                type="button"
                className="family-action cursor-pointer"
                onClick={() => choose(false)}
              >
                Sterne
              </button>
            </>
          ) : (
            <button
              type="button"
              className="family-action cursor-pointer"
              onClick={() => setIndex(last ? 0 : index + 1)}
            >
              {next}
              {last ? (
                <RotateCcw className="size-4" />
              ) : (
                <ArrowRight className="size-4" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
