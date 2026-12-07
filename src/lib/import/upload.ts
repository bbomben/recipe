import { FILES_PROMPT, readRecipe, type AiResult } from "./ai";

export type UploadFile = { name: string; type: string; data: Buffer };
export type UploadResult = AiResult;

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

/** Read a recipe from photos and PDFs. */
export async function recipeFromFiles(files: UploadFile[]): Promise<UploadResult> {
  return readRecipe({
    files: files.map((f) => ({ mimeType: f.type, base64: f.data.toString("base64") })),
    text: FILES_PROMPT,
  });
}
