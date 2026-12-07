import type Anthropic from "@anthropic-ai/sdk";
import { FILES_PROMPT, readRecipe, type AiResult } from "./ai";

export type UploadFile = { name: string; type: string; data: Buffer };
export type UploadResult = AiResult;

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

/** Read a recipe from photos and PDFs with Claude. */
export async function recipeFromFiles(files: UploadFile[]): Promise<UploadResult> {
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
  content.push({ type: "text", text: FILES_PROMPT });
  return readRecipe(content);
}
