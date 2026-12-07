import Anthropic from "@anthropic-ai/sdk";
import { ApiError, GoogleGenAI } from "@google/genai";
import type { Nutrition, ParsedRecipe } from "./parse";
import { cleanCategories, DIETS, MAINS, MEALS } from "@/lib/categories";

/**
 * An AI model reads recipes the structured data can't give us: photos, PDFs,
 * pages with no schema.org data, and pages that block our own server.
 *
 * Gemini's free tier is used when GEMINI_API_KEY is set (free, but Google may
 * use what's sent to improve its products). ANTHROPIC_API_KEY, the paid
 * option, is used otherwise.
 */

export type AiFailure = "setup" | "notrecipe" | "unreadable" | "busy";
export type AiResult =
  | { ok: true; recipe: ParsedRecipe; nutritionFromRecipe: boolean }
  | { ok: false; reason: AiFailure };

const CLAUDE_MODEL = "claude-opus-5-5";
// A free-tier Gemini model that reads images and PDFs and can fetch pages
// while answering in JSON. Override with GEMINI_MODEL if Google retires it.
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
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
    "cook_minutes", "total_minutes", "ingredients", "steps", "tags", "categories", "nutrition",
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
    categories: {
      type: "object",
      additionalProperties: false,
      required: ["meals", "cuisines", "diets", "mains"],
      description: "How to file the recipe, for filters.",
      properties: {
        meals: { type: "array", items: { type: "string", enum: [...MEALS] }, description: "One or two kinds of dish." },
        cuisines: { type: "array", items: { type: "string" }, description: 'Zero to two lowercase cuisines, e.g. "italian", "middle eastern".' },
        diets: {
          type: "array",
          items: { type: "string", enum: [...DIETS] },
          description: "Every diet the recipe fits as written. high-protein means 25 g or more per serving; low-carb 15 g or less.",
        },
        mains: { type: "array", items: { type: "string", enum: [...MAINS] }, description: "One or two main ingredients." },
      },
    },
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
- File the recipe under categories: what kind of dish it is, its cuisine, the diets it fits as written, and its main ingredients.
- Nutrition is per serving. If the recipe prints nutrition facts, copy them and set from_recipe to true. Otherwise estimate calories and macros for one serving from the ingredients and servings, using typical values for each ingredient, and set from_recipe to false.
- If there is no recipe at all, set found to false and fill the rest with empty values.`;

export const FILES_PROMPT = `These files are a recipe: a photo of a cookbook page or recipe card, a screenshot, or a PDF.
Read handwriting carefully: if a word is illegible, give your best reading rather than leaving it out.
${RULES}`;

export const PAGE_PROMPT = (url: string) => `Below is the text of the web page ${url}, with the menus and markup taken out.
Ignore the life story, ads, comments and links to other recipes: take the recipe itself.
${RULES}`;

export const FETCH_PROMPT = (url: string) => `Open ${url} with your URL tool and read the recipe on it.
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
  categories?: { meals: string[]; cuisines: string[]; diets: string[]; mains: string[] };
  nutrition: { from_recipe: boolean } & Record<NutrientKey, number | null>;
};

export function aiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY);
}

export type AiFile = { mimeType: string; base64: string };

/**
 * Ask the model to read a recipe from files and/or text. With fetchUrl, the
 * model may open that page itself, for pages that turn our server away.
 */
export async function readRecipe(input: { files?: AiFile[]; text: string; fetchUrl?: string }): Promise<AiResult> {
  let raw: string | AiFailure;
  if (process.env.GEMINI_API_KEY) raw = await askGemini(input);
  else if (process.env.ANTHROPIC_API_KEY) raw = await askClaude(input);
  else return { ok: false, reason: "setup" };
  if (raw === "setup" || raw === "busy" || raw === "unreadable" || raw === "notrecipe") return { ok: false, reason: raw };

  let out: Extracted;
  try {
    out = JSON.parse(jsonPart(raw));
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  if (!out || !Array.isArray(out.ingredients) || !Array.isArray(out.steps)) return { ok: false, reason: "unreadable" };
  return toRecipe(out);
}

/** The JSON object in a reply, without any code fence around it. */
function jsonPart(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : text;
}

async function askGemini({ files = [], text, fetchUrl }: { files?: AiFile[]; text: string; fetchUrl?: string }) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          role: "user",
          parts: [...files.map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.base64 } })), { text }],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: SCHEMA,
        maxOutputTokens: 16000,
        ...(fetchUrl ? { tools: [{ urlContext: {} }] } : {}),
      },
    });
    const reason = response.candidates?.[0]?.finishReason;
    if (reason && reason !== "STOP") return "unreadable";
    return response.text ?? "unreadable";
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401 || error.status === 403) return "setup";
      if (error.status === 429 || error.status >= 500) return "busy";
      return "unreadable";
    }
    throw error;
  }
}

async function askClaude({ files = [], text, fetchUrl }: { files?: AiFile[]; text: string; fetchUrl?: string }) {
  const client = new Anthropic();
  const content: Anthropic.Beta.BetaContentBlockParam[] = files.map((f) =>
    f.mimeType === "application/pdf"
      ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: f.base64 } }
      : {
          type: "image" as const,
          source: {
            type: "base64" as const,
            media_type: f.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif",
            data: f.base64,
          },
        },
  );
  content.push({ type: "text", text });
  const tools: Anthropic.Beta.BetaToolUnion[] | undefined = fetchUrl
    ? [
        {
          type: "web_fetch_20260318",
          name: "web_fetch",
          max_uses: 2,
          max_content_tokens: 40_000,
          allowed_domains: [new URL(fetchUrl).hostname],
        },
      ]
    : undefined;

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  let response: Anthropic.Beta.BetaMessage | undefined;
  try {
    // A long server-tool turn can pause; send it back so it carries on.
    for (let round = 0; round < 3; round++) {
      response = await client.beta.messages.create({
        model: CLAUDE_MODEL,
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
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return "setup";
    if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) return "busy";
    if (error instanceof Anthropic.BadRequestError) return "unreadable";
    throw error;
  }
  if (!response || response.stop_reason !== "end_turn") return "unreadable";
  // With tools, the answer is the last text block, after the fetch results.
  const block = response.content.findLast((b) => b.type === "text");
  return block && block.type === "text" ? block.text : "unreadable";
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
    ...(out.categories ? { categories: cleanCategories(out.categories) } : {}),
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
