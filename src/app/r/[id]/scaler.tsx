"use client";

import { useState } from "react";
import { scaleLine } from "@/lib/scale";

export function Ingredients({ items, servings }: { items: { text: string }[]; servings: number | null }) {
  // Default to one person; the original yield is shown for reference.
  const [count, setCount] = useState(1);
  const factor = servings ? count / servings : count;
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-2xl font-black uppercase">Ingredients</h2>
        <div className="flex items-center gap-2 font-mono">
          <button className="brut-step" aria-label="Fewer servings" onClick={() => setCount((c) => Math.max(1, c - 1))}>
            −
          </button>
          <span className="min-w-20 text-center text-sm uppercase">
            {servings ? `${count} ${count === 1 ? "person" : "people"}` : `×${count}`}
          </span>
          <button className="brut-step" aria-label="More servings" onClick={() => setCount((c) => c + 1)}>
            +
          </button>
        </div>
      </div>
      <ul className="brut-box divide-y-2 divide-[var(--ink)]">
        {items.map((i, n) => (
          <li key={n} className="px-4 py-3">
            {scaleLine(i.text, factor)}
          </li>
        ))}
      </ul>
    </section>
  );
}
