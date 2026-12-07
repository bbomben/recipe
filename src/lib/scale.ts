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

/** Things counted by the piece, singular to plural. */
const COUNTABLE: Record<string, string> = {
  egg: "eggs", yolk: "yolks", white: "whites", clove: "cloves", can: "cans", jar: "jars", onion: "onions",
  shallot: "shallots", banana: "bananas", tomato: "tomatoes", potato: "potatoes", lemon: "lemons", lime: "limes",
  orange: "oranges", apple: "apples", pear: "pears", peach: "peaches", carrot: "carrots", pepper: "peppers",
  jalapeño: "jalapeños", jalapeno: "jalapenos", avocado: "avocados", cucumber: "cucumbers", leaf: "leaves",
  stalk: "stalks", sprig: "sprigs", slice: "slices", strip: "strips", fillet: "fillets", breast: "breasts",
  thigh: "thighs", sheet: "sheets", stick: "sticks", package: "packages", packet: "packets", bunch: "bunches",
  head: "heads", tortilla: "tortillas", bagel: "bagels", bun: "buns", date: "dates",
};
const SINGULAR = Object.fromEntries(Object.entries(COUNTABLE).map(([one, more]) => [more, one]));

/** Tablespoons of beaten egg, yolk or white in one large egg. */
const EGG_TBSP = { egg: 3, yolk: 1, white: 2 } as const;
type EggPart = keyof typeof EGG_TBSP;

/**
 * Make the counted noun agree with the amount ("¼ egg", "2 cans"). Only the
 * words before any "(" or "," are looked at, and only known nouns change, so
 * "2 large eggs" works and adjectives are left alone.
 */
function countNoun(text: string, many: boolean): { words: string; kind?: EggPart } {
  const head = text.split(/[(,]/)[0];
  const tokens = [...head.matchAll(/\p{L}+/gu)].slice(0, 4);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i][0];
    const lower = tok.toLowerCase();
    const one = COUNTABLE[lower] ? lower : SINGULAR[lower];
    if (!one) continue;
    const next = tokens[i + 1]?.[0].toLowerCase();
    // "egg yolks": the yolk is what's counted. A white is only an egg white.
    if (one === "egg" && next && /^(yolk|white)s?$/.test(next)) continue;
    if (one === "white" && tokens[i - 1]?.[0].toLowerCase() !== "egg") continue;
    let word = many ? COUNTABLE[one] : one;
    if (tok[0] !== tok[0].toLowerCase()) word = word[0].toUpperCase() + word.slice(1);
    const at = tokens[i].index!;
    const kind = one in EGG_TBSP ? (one as EggPart) : undefined;
    return { words: text.slice(0, at) + word + text.slice(at + tok.length), kind };
  }
  return { words: text };
}

/** You can't crack a quarter of an egg: say how much of a beaten one to use. */
function eggHint(qty: number, kind: EggPart) {
  const whole = Math.floor(qty + 1e-9);
  const part = qty - whole;
  if (part < 1e-6) return "";
  const t = settle(part * EGG_TBSP[kind], "tbsp");
  if (t.unit === "pinch") return "";
  const n = fmt(t.qty, UNITS[t.unit].grid);
  const measure = `${n} ${UNITS[t.unit].words[parse(n) > 1 ? 1 : 0]}`;
  const name = kind === "egg" ? "egg" : `egg ${kind}`;
  return whole
    ? ` — use ${whole}, then beat 1 more ${name} and use ${measure}`
    : ` — beat 1 ${name} and use ${measure}`;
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
    const qa = fmt(a);
    const amount = `${qa}${b !== null ? `–${fmt(b)}` : ""}`;
    if (!/^[\p{L}(]/u.test(after)) return `${amount}${rest}`;
    const many = b !== null || parse(qa) > 1;
    const { words, kind } = countNoun(after, many);
    const hint = b === null && kind ? eggHint(parse(qa), kind) : "";
    return `${amount} ${words}${hint}`;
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
