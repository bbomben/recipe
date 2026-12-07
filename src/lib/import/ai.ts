import Anthropic from "@anthropic-ai/sdk";
import type { Nutrition, ParsedRecipe } from "./parse";

/**
 * Claude reads recipes the structured data can't give us: photos, PDFs, pages
 * with no schema.org data, and pages that block our own server.
 */

export type AiFailure = "setup" | "notrecipe" | "unreadable" | "busy";
export type AiResult =
  | { ok: true; recipe: ParsedRecipe; nutritionFromRecipe: boolean }
  | { ok: false; reason: AiFailure };

const MODEL = "claude-opus-5-5";
const nullable = (type: string) => ({ type: [type, "null"] });

const NUTRIENTS = {
  calories: "kcal",
  protein_g: "grams of protein",
  carbs_g: "grams of carbohydrate",
  fat_g: "grams of fat",
  saturated_fat_g: "grams of saturated fat",
  fiber_g: "grams of fibre",
  sugar_g: "grams of sugar",
  sodium_mg: "milligrams of sodium",
} as const;
type NutrientKey = keyof typeof NUTRIENTS;

/** What Claude fills in: the same fields the link importer saves. */
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "found", "title", "description", "servings", "servings_label", "prep_minutes",
    "cook_minutes", "total_minutes", "ingredients", "steps", "tags", "nutrition",
  ],
  properties: {
    found: { type: "boolean", description: "False if there is no recipe here." },
    title: { type: "string" },
    description: nullable("string"),
    servings: { ...nullable("number"), description: "How many people or portions the recipe makes, as a number." },
    servings_label: { ...nullable("string"), description: 'The yield as written, e.g. "1 loaf" or "12 cookies".' },
    prep_minutes: nullable("integer"),
    cook_minutes: nullable("integer"),
    total_minutes: nullable("integer"),
    ingredients: {
      type: "array",
      items: { type: "string" },
      description: 'One ingredient per item, amount first, as written: "1 1/2 cups all-purpose flour".',
    },
    steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["text", "section"],
        properties: {
          text: { type: "string" },
          section: { ...nullable("string"), description: 'Heading the step sits under, e.g. "For the glaze".' },
        },
      },
    },
    tags: { type: "array", items: { type: "string" }, description: "A few lowercase tags: meal, cuisine, main ingredient." },
    nutrition: {
      type: "object",
      additionalProperties: false,
      required: ["from_recipe", ...Object.keys(NUTRIENTS)],
      description: "Per serving. Copy it if the recipe prints it; otherwise estimate it from the ingredients.",
      properties: {
        from_recipe: { type: "boolean", description: "True if the recipe itself prints these numbers." },
        ...Object.fromEntries(Object.entries(NUTRIENTS).map(([k, d]) => [k, { ...nullable("number"), description: d }])),
      },
    },
  },
} as const;

const RULES = `Transcribe the recipe into the schema.

- Copy amounts and ingredient names exactly as written, including fractions and units. Don't convert or round anything.
- One ingredient per item, starting with its amount, in the order the recipe lists them. Leave out headings that group the ingredients.
- Steps in order, one instruction per step, with any heading the recipe gives them in "section".
- Leave a field null when the recipe doesn't say. Don't invent times, servings or ingredients.
- If there are several recipes, take the main one.
- Nutrition is per serving. If the recipe prints nutrition facts, copy them and set from_recipe to true. Otherwise estimate calories and macros for one serving from the ingredients and servings, using typical values for each ingredient, and set from_recipe to false.
- If there is no recipe at all, set found to false and fill the rest with empty values.`;

export const FILES_PROMPT = `These files are a recipe: a photo of a cookbook page or recipe card, a screenshot, or a PDF.
Read handwriting carefully: if a word is illegible, give your best reading rather than leaving it out.
${RULES}`;

export const PAGE_PROMPT = (url: string) => `Below is the text of the web page ${url}, with the menus and markup taken out.
Ignore the life story, ads, comments and links to other recipes: take the recipe itself.
${RULES}`;

export const FETCH_PROMPT = (url: string) => `Fetch ${url} with the web_fetch tool and read the recipe on it.
Ignore the life story, ads, comments and links to other recipes: take the recipe itself.
If the page can't be fetched or is a bot check, set found to false.
${RULES}`;

type Extracted = {
  found: boolean;
  title: string;
  description: string | null;
  servings: number | null;
  servings_label: string | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  total_minutes: number | null;
  ingredients: string[];
  steps: { text: string; section: string | null }[];
  tags: string[];
  nutrition: { from_recipe: boolean } & Record<NutrientKey, number | null>;
};

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/**
 * Ask Claude to read a recipe. With a hostname, Claude may fetch pages on that
 * site (and only that site) itself, for pages that turn our server away.
 */
export async function readRecipe(
  content: Anthropic.Beta.BetaContentBlockParam[],
  options: { fetchHost?: string } = {},
): Promise<AiResult> {
  if (!aiConfigured()) return { ok: false, reason: "setup" };
  const client = new Anthropic();
  const tools: Anthropic.Beta.BetaToolUnion[] | undefined = options.fetchHost
    ? [
        {
          type: "web_fetch_20260318",
          name: "web_fetch",
          max_uses: 2,
          max_content_tokens: 40_000,
          allowed_domains: [options.fetchHost],
        },
      ]
    : undefined;

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  let response: Anthropic.Beta.BetaMessage | undefined;
  try {
    // A long server-tool turn can pause; send it back so it carries on.
    for (let round = 0; round < 3; round++) {
      response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        // If a safety check declines the request, retry on the model Anthropic
        // recommends for that case instead of failing.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
        ...(tools ? { tools } : {}),
        messages,
      });
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content });
    }
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      return { ok: false, reason: "setup" };
    }
    if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
      return { ok: false, reason: "busy" };
    }
    if (error instanceof Anthropic.BadRequestError) return { ok: false, reason: "unreadable" };
    throw error;
  }

  if (!response || response.stop_reason !== "end_turn") return { ok: false, reason: "unreadable" };
  // With tools, the answer is the last text block, after the fetch results.
  const text = response.content.findLast((b) => b.type === "text");
  if (!text || text.type !== "text") return { ok: false, reason: "unreadable" };

  let out: Extracted;
  try {
    out = JSON.parse(text.text);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  return toRecipe(out);
}

function toRecipe(out: Extracted): AiResult {
  const ingredients = out.ingredients.map((t) => t.trim()).filter(Boolean);
  if (!out.found || !ingredients.length) return { ok: false, reason: "notrecipe" };

  const recipe: ParsedRecipe = {
    title: out.title.trim() || "Untitled recipe",
    description: out.description?.trim() || undefined,
    servings: out.servings ?? undefined,
    servings_label: out.servings_label?.trim() || undefined,
    prep_minutes: out.prep_minutes ?? undefined,
    cook_minutes: out.cook_minutes ?? undefined,
    total_minutes: out.total_minutes ?? undefined,
    ingredients: ingredients.map((t) => ({ text: t })),
    steps: out.steps
      .filter((s) => s.text.trim())
      .map((s) => ({ text: s.text.trim(), ...(s.section?.trim() ? { section: s.section.trim() } : {}) })),
    tags: [...new Set(out.tags.map((t) => t.trim().toLowerCase()).filter((t) => t && t.length < 30))].slice(0, 12),
    nutrition: nutrition(out.nutrition),
  };
  if (!recipe.total_minutes && (recipe.prep_minutes || recipe.cook_minutes)) {
    recipe.total_minutes = (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
  }
  return { ok: true, recipe, nutritionFromRecipe: out.nutrition?.from_recipe ?? false };
}

function nutrition(n: Extracted["nutrition"] | undefined): Nutrition | undefined {
  if (!n) return undefined;
  const out: Nutrition = { per: "serving" };
  for (const key of Object.keys(NUTRIENTS) as NutrientKey[]) {
    const v = n[key];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[key] = v;
  }
  return Object.keys(out).length > 1 ? out : undefined;
}
