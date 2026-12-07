import Anthropic from "@anthropic-ai/sdk";
import type { ParsedRecipe } from "./parse";

export type UploadFile = { name: string; type: string; data: Buffer };

export type UploadResult =
  | { ok: true; recipe: ParsedRecipe }
  | { ok: false; reason: "setup" | "notrecipe" | "unreadable" | "busy" };

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

const nullable = (type: string) => ({ type: [type, "null"] });

/** What Claude fills in: the same fields the link importer saves. */
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "found", "title", "description", "servings", "servings_label", "prep_minutes",
    "cook_minutes", "total_minutes", "ingredients", "steps", "tags",
  ],
  properties: {
    found: { type: "boolean", description: "False if the files hold no recipe." },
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
  },
} as const;

const PROMPT = `These files are a recipe: a photo of a cookbook page or recipe card, a screenshot, or a PDF.
Transcribe it into the schema.

- Copy amounts and ingredient names exactly as written, including fractions and units. Don't convert or round anything.
- One ingredient per item, starting with its amount, in the order the recipe lists them. Leave out headings that group the ingredients.
- Steps in order, one instruction per step, with any heading the recipe gives them in "section".
- Read handwriting carefully. If a word is illegible, give your best reading rather than leaving it out.
- Leave a field null when the recipe doesn't say. Don't invent times, servings or ingredients.
- If there are several recipes, take the main one, the one with the most of its page.
- If the files hold no recipe at all, set found to false and fill the rest with empty values.`;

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
};

/** Read a recipe from photos and PDFs with Claude. */
export async function recipeFromFiles(files: UploadFile[]): Promise<UploadResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "setup" };
  const client = new Anthropic();

  const content: Anthropic.Beta.BetaContentBlockParam[] = files.map((f) =>
    f.type === "application/pdf"
      ? {
          type: "document" as const,
          source: { type: "base64" as const, media_type: "application/pdf" as const, data: f.data.toString("base64") },
        }
      : {
          type: "image" as const,
          source: { type: "base64" as const, media_type: f.type as ImageType, data: f.data.toString("base64") },
        },
  );
  content.push({ type: "text", text: PROMPT });

  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // If a safety check declines the request, retry on the model Anthropic
      // recommends for that case instead of failing.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content }],
    });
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

  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
    return { ok: false, reason: "unreadable" };
  }
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") return { ok: false, reason: "unreadable" };

  let out: Extracted;
  try {
    out = JSON.parse(text.text);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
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
  };
  if (!recipe.total_minutes && (recipe.prep_minutes || recipe.cook_minutes)) {
    recipe.total_minutes = (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
  }
  return { ok: true, recipe };
}
