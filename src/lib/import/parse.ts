import type { Categories } from "@/lib/categories";

export type Ingredient = { text: string };
export type Step = { text: string; section?: string };
export type Nutrition = Partial<
  Record<"calories" | "protein_g" | "carbs_g" | "fat_g" | "saturated_fat_g" | "fiber_g" | "sugar_g" | "sodium_mg" | "cholesterol_mg", number>
> & { per?: string };

export type ParsedRecipe = {
  title: string;
  description?: string;
  image_url?: string;
  servings?: number;
  servings_label?: string;
  prep_minutes?: number;
  cook_minutes?: number;
  total_minutes?: number;
  ingredients: Ingredient[];
  steps: Step[];
  nutrition?: Nutrition;
  tags: string[];
  /** Set when the AI model sorted the recipe; otherwise the rules do it on save. */
  categories?: Categories;
};

type Json = Record<string, unknown>;

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", frac12: "½", frac14: "¼", frac34: "¾", deg: "°", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…",
};

export function clean(s: unknown): string {
  if (typeof s !== "string") return "";
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+\d*);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?)])/g, "$1")
    .trim();
}

/** ISO 8601 duration such as PT1H30M to minutes. */
export function minutes(v: unknown): number | undefined {
  if (typeof v !== "string") return undefined;
  const m = v.match(/P(?:(\d+)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?/i);
  if (!m) return undefined;
  const total = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return total > 0 ? Math.round(total) : undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return undefined;
  const m = v.replace(",", ".").match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : undefined;
}

function first<T>(v: T | T[] | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function hasType(node: Json, type: string) {
  const t = node["@type"];
  return Array.isArray(t) ? t.includes(type) : t === type;
}

function findRecipe(node: unknown): Json | undefined {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return undefined;
  }
  const obj = node as Json;
  if (hasType(obj, "Recipe")) return obj;
  for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item"]) {
    const r = findRecipe(obj[key]);
    if (r) return r;
  }
  return undefined;
}

function image(v: unknown): string | undefined {
  const i = first(v as unknown[]);
  if (typeof i === "string") return i;
  if (i && typeof i === "object") return (i as Json).url as string | undefined;
  return undefined;
}

function steps(v: unknown, section?: string): Step[] {
  if (!v) return [];
  if (typeof v === "string") {
    return v.split(/\n+|(?<=\.)\s{2,}/).map(clean).filter(Boolean).map((text) => ({ text, section }));
  }
  if (Array.isArray(v)) return v.flatMap((s) => steps(s, section));
  const o = v as Json;
  if (hasType(o, "HowToSection")) return steps(o.itemListElement, clean(o.name) || section);
  const text = clean(o.text) || clean(o.name);
  return text ? [{ text, section }] : [];
}

function nutrition(v: unknown): Nutrition | undefined {
  if (!v || typeof v !== "object") return undefined;
  const n = v as Json;
  const out: Nutrition = {
    calories: num(n.calories),
    protein_g: num(n.proteinContent),
    carbs_g: num(n.carbohydrateContent),
    fat_g: num(n.fatContent),
    saturated_fat_g: num(n.saturatedFatContent),
    fiber_g: num(n.fiberContent),
    sugar_g: num(n.sugarContent),
    sodium_mg: num(n.sodiumContent),
    cholesterol_mg: num(n.cholesterolContent),
    per: clean(n.servingSize) || "serving",
  };
  const has = Object.entries(out).some(([k, val]) => k !== "per" && typeof val === "number");
  return has ? out : undefined;
}

function tags(r: Json): string[] {
  const raw = [r.recipeCategory, r.recipeCuisine, r.keywords].flatMap((v) =>
    Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [],
  );
  return [...new Set(raw.map((t) => clean(t).toLowerCase()).filter((t) => t && t.length < 30))].slice(0, 12);
}

/** Pull a schema.org Recipe out of a page's JSON-LD blocks. */
export function parseJsonLd(html: string): ParsedRecipe | undefined {
  const blocks = html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, body] of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(body.trim());
    } catch {
      try {
        data = JSON.parse(body.trim().replace(/[\u0000-\u001f]+/g, " "));
      } catch {
        continue;
      }
    }
    const r = findRecipe(data);
    if (!r) continue;
    const ingredients = ((r.recipeIngredient ?? r.ingredients ?? []) as unknown[])
      .map(clean)
      .filter(Boolean)
      .map((text) => ({ text }));
    const yieldRaw = first(r.recipeYield as unknown[]);
    const parsed: ParsedRecipe = {
      title: clean(r.name) || "Untitled recipe",
      description: clean(r.description) || undefined,
      image_url: image(r.image),
      servings: num(yieldRaw),
      servings_label: clean(typeof yieldRaw === "number" ? String(yieldRaw) : yieldRaw) || undefined,
      prep_minutes: minutes(r.prepTime),
      cook_minutes: minutes(r.cookTime),
      total_minutes: minutes(r.totalTime),
      ingredients,
      steps: steps(r.recipeInstructions),
      nutrition: nutrition(r.nutrition),
      tags: tags(r),
    };
    if (!parsed.total_minutes && (parsed.prep_minutes || parsed.cook_minutes)) {
      parsed.total_minutes = (parsed.prep_minutes ?? 0) + (parsed.cook_minutes ?? 0);
    }
    if (parsed.ingredients.length) return parsed;
  }
  return undefined;
}

export function pageTitle(html: string): string | undefined {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1];
  return clean(og ?? html.match(/<title[^>]*>([^<]+)/i)?.[1]) || undefined;
}

/**
 * The readable text of a page, for the AI model to read when it has no recipe data:
 * scripts, styles, menus and footers out, block breaks kept as new lines.
 */
export function pageText(html: string): string {
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  const text = body
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|template|nav|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .split("\n")
    .map(clean)
    .filter(Boolean)
    .join("\n");
  // Long pages are mostly comments after the recipe; 150k characters is
  // about 40k tokens, far more than any recipe needs.
  return text.slice(0, 150_000);
}
