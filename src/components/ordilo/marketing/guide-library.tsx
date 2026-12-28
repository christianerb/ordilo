"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Search } from "lucide-react";
import type { Guide } from "@/content/guides";

type Teaser = Pick<Guide, "title" | "slug" | "description" | "topic"> & {
  cover?: string;
};

export function GuideLibrary({ items }: { items: Teaser[] }) {
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/);
  const hits = items.filter((item) =>
    terms.every((term) =>
      [item.title, item.topic, item.description, item.slug]
        .join(" ")
        .toLowerCase()
        .includes(term),
    ),
  );
  return (
    <section id="artikel" className="journal-section">
      <div className="journal-search">
        <h2 className="family-display">Alle Ratgeber</h2>
        <label>
          <Search size={20} aria-hidden="true" />
          <input
            type="search"
            aria-label="Ratgeber durchsuchen"
            placeholder="Thema suchen"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <p role="status" className="my-4 text-sm">
        {query
          ? hits.length === 0
            ? "Kein Treffer. Probiere einen kürzeren Begriff."
            : hits.length + " von " + items.length + " Artikeln"
          : ""}
      </p>
      <div className="journal-stories">
        {hits.map((item) => (
          <article key={item.slug}>
            <div>
              <p className="journal-label">{item.topic}</p>
              <h3 className="family-display">
                <Link href={"/ratgeber/" + item.slug} className="focus-ring">
                  {item.title}
                </Link>
              </h3>
              <p>{item.description}</p>
            </div>
            {item.cover ? (
              <Image
                alt=""
                width={128}
                height={128}
                src={"/ordilo-" + item.cover + ".webp"}
              />
            ) : (
              <ArrowUpRight aria-hidden="true" size={21} />
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
