"use client";

import { useState } from "react";

const FRACTIONS: Record<string, number> = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅛": 0.125 };

function fmt(n: number) {
  const whole = Math.floor(n);
  const rest = n - whole;
  const nice: [number, string][] = [[0.125, "⅛"], [0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"]];
  for (const [v, s] of nice) if (Math.abs(rest - v) < 0.04) return whole ? `${whole}${s}` : s;
  if (rest < 0.04) return String(whole);
  if (rest > 0.96) return String(whole + 1);
  return n.toFixed(n < 10 ? 1 : 0);
}

/** Scale the leading quantity of an ingredient line ("1 1/2 cups", "2-3", "½"). */
export function scaleLine(text: string, factor: number) {
  if (factor === 1) return text;
  const re = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?\s*[½⅓⅔¼¾⅛]?|[½⅓⅔¼¾⅛])(\s*[-–]\s*(\d+(?:\.\d+)?))?/;
  const m = text.match(re);
  if (!m) return text;
  const parse = (s: string) => {
    s = s.trim();
    const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
    if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
    const frac = s.match(/^(\d+)\/(\d+)$/);
    if (frac) return Number(frac[1]) / Number(frac[2]);
    const uni = s.match(/^(\d*(?:\.\d+)?)\s*([½⅓⅔¼¾⅛])$/);
    if (uni) return Number(uni[1] || 0) + FRACTIONS[uni[2]];
    return Number(s);
  };
  const a = fmt(parse(m[1]) * factor);
  const b = m[3] ? `–${fmt(Number(m[3]) * factor)}` : "";
  return `${a}${b}${text.slice(m[0].length)}`;
}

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
