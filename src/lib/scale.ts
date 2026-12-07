/**
 * Scale the leading quantity of an ingredient line, and write the result the
 * way a cook would measure it: kitchen fractions instead of decimals, and a
 * smaller unit when the amount gets too small for the original one
 * ("0.1 cup" becomes "1½ tablespoons", "0.03 teaspoon" becomes "a pinch").
 */

const UNICODE: Record<string, number> = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8 };
const GLYPH: [number, string][] = [[1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"]];

type UnitKey = "cup" | "tbsp" | "tsp" | "oz" | "lb" | "g" | "kg" | "ml" | "l";

type Unit = {
  re: RegExp;
  /** Singular and plural, used when the line names the unit in full or we change it. */
  words: [string, string];
  /** Fractions that unit is measured in; empty for metric, which uses decimals. */
  grid: number[];
};

const UNITS: Record<UnitKey, Unit> = {
  cup: { re: /^(cups?|c\.)(?![a-z])/i, words: ["cup", "cups"], grid: [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4] },
  tbsp: { re: /^(tablespoons?|tbsps?\.?|tbls?\.?|tbs\.?)(?![a-z])/i, words: ["tablespoon", "tablespoons"], grid: [1 / 2] },
  tsp: { re: /^(teaspoons?|tsps?\.?)(?![a-z])/i, words: ["teaspoon", "teaspoons"], grid: [1 / 8, 1 / 4, 1 / 2, 3 / 4] },
  oz: { re: /^(ounces?|oz\.?)(?![a-z])/i, words: ["ounce", "ounces"], grid: [1 / 4, 1 / 2, 3 / 4] },
  lb: { re: /^(pounds?|lbs?\.?)(?![a-z])/i, words: ["pound", "pounds"], grid: [1 / 4, 1 / 2, 3 / 4] },
  kg: { re: /^(kilograms?|kgs?\.?)(?![a-z])/i, words: ["kg", "kg"], grid: [] },
  g: { re: /^(grams?|g\.?)(?![a-z])/i, words: ["g", "g"], grid: [] },
  ml: { re: /^(millilit(?:er|re)s?|ml\.?)(?![a-z])/i, words: ["ml", "ml"], grid: [] },
  l: { re: /^(lit(?:er|re)s?|l\.?)(?![a-z])/i, words: ["l", "l"], grid: [] },
};
// Order matters: "tbsp" before "tsp", "kg" before "g".
const UNIT_ORDER: UnitKey[] = ["cup", "tbsp", "tsp", "oz", "lb", "kg", "g", "ml", "l"];

/** Teaspoons in one of each volume unit. */
const TSP: Partial<Record<UnitKey, number>> = { cup: 48, tbsp: 3, tsp: 1 };

/** Snap to the nearest whole-plus-fraction from the grid; metric gets plain decimals. */
function fmt(n: number, grid: number[] = GLYPH.map(([v]) => v)) {
  if (n >= 10 || grid.length === 0) {
    if (n >= 10) return String(Math.round(n));
    const d = n >= 1 ? Math.round(n * 2) / 2 : Math.max(0.1, Math.round(n * 10) / 10);
    return String(d);
  }
  const whole = Math.floor(n);
  let best = whole;
  for (const f of [...grid, 1]) if (Math.abs(n - (whole + f)) < Math.abs(n - best)) best = whole + f;
  // Never round a real amount away to nothing.
  if (best === 0) best = grid[0];
  const w = Math.floor(best + 1e-9);
  const rest = best - w;
  const glyph = GLYPH.find(([v]) => Math.abs(v - rest) < 1e-6)?.[1] ?? "";
  return w && glyph ? `${w}${glyph}` : glyph || String(w);
}

function parse(s: string) {
  s = s.trim();
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const uni = s.match(/^(\d*(?:\.\d+)?)\s*([½⅓⅔¼¾⅛])$/);
  if (uni) return Number(uni[1] || 0) + UNICODE[uni[2]];
  return Number(s);
}

/** Pick the unit an amount reads best in, converting down when it gets too small. */
function settle(qty: number, unit: UnitKey): { qty: number; unit: UnitKey | "pinch" } {
  const tsp = TSP[unit];
  if (tsp !== undefined) {
    const total = qty * tsp;
    if (unit === "cup" && qty >= 1 / 4) return { qty, unit };
    if ((unit === "cup" || unit === "tbsp") && total >= 3) return { qty: total / 3, unit: "tbsp" };
    if (total >= 1 / 16) return { qty: total, unit: "tsp" };
    return { qty: 0, unit: "pinch" };
  }
  if (unit === "lb" && qty < 1 / 4) return settle(qty * 16, "oz");
  if (unit === "oz" && qty < 1) return { qty: qty * 28.35, unit: "g" };
  if (unit === "kg" && qty < 1) return { qty: qty * 1000, unit: "g" };
  if (unit === "l" && qty < 1) return { qty: qty * 1000, unit: "ml" };
  return { qty, unit };
}

export function scaleLine(text: string, factor: number) {
  if (factor === 1) return text;
  const re = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[½⅓⅔¼¾⅛])?|[½⅓⅔¼¾⅛])(\s*[-–]\s*(\d+(?:\.\d+)?))?/;
  const m = text.match(re);
  if (!m) return text;
  const a = parse(m[1]) * factor;
  const b = m[3] ? Number(m[3]) * factor : null;
  let rest = text.slice(m[0].length);

  const lead = rest.match(/^\s*/)![0];
  const after = rest.slice(lead.length);
  const key = UNIT_ORDER.find((k) => UNITS[k].re.test(after));

  if (!key) {
    // A count ("2 eggs"): keep the words, with one space after the number.
    const amount = `${fmt(a)}${b !== null ? `–${fmt(b)}` : ""}`;
    return /^[\p{L}(]/u.test(after) ? `${amount} ${after}` : `${amount}${rest}`;
  }

  const written = after.match(UNITS[key].re)![0];
  rest = after.slice(written.length);
  const target = settle(a, key);
  if (target.unit === "pinch") {
    const tail = rest.replace(/^\s+/, "");
    return /^\p{L}/u.test(tail) ? `a pinch of ${tail}` : `a pinch${rest}`;
  }
  const to = target.unit;
  const ratio = target.qty / a;
  const grid = UNITS[to].grid;
  const qa = fmt(target.qty, grid);
  const qb = b !== null ? fmt(b * ratio, grid) : null;
  const amount = `${qa}${qb !== null ? `–${qb}` : ""}`;

  // Keep the recipe's own abbreviation when the unit didn't change; otherwise,
  // or when it was spelled out, write the word with the right plural.
  const spelledOut = UNITS[key].words.includes(written.toLowerCase());
  let word = written;
  if (to !== key || spelledOut) word = UNITS[to].words[qb !== null || parse(qa) > 1 ? 1 : 0];
  return `${amount} ${word}${rest}`;
}
