"use client";

import { useRef, useState, useTransition } from "react";
import { uploadRecipe } from "./actions";

const LIMIT = 4_400_000;
const LONG_EDGE = 2000;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];

/** Phone photos run 3–6 MB each; 2000px JPEG keeps the text sharp at a fraction. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Photos of cookbook pages, recipe cards or screenshots, or a PDF. */
export function UploadForm() {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState("");

  async function send(list: FileList | null) {
    setProblem("");
    if (!list?.length) return;
    const files = await Promise.all([...list].map(shrink));
    if (files.some((f) => !ACCEPTED.includes(f.type))) {
      setProblem("This browser can't open that photo format (HEIC). Export it as a JPEG, or upload from your phone.");
      return;
    }
    if (files.reduce((n, f) => n + f.size, 0) > LIMIT) {
      setProblem("That's too big to send. Try fewer photos, or a smaller PDF (under 4 MB).");
      return;
    }
    const data = new FormData();
    files.forEach((f) => data.append("files", f));
    start(() => uploadRecipe(data));
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic,application/pdf"
        multiple
        className="sr-only"
        onChange={(e) => {
          send(e.currentTarget.files);
          e.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        className="brut-box self-start px-4 py-2 font-mono text-sm font-bold uppercase disabled:opacity-60"
        disabled={pending}
        onClick={() => input.current?.click()}
      >
        {pending ? "Reading your recipe…" : "Or upload a photo or PDF"}
      </button>
      {pending && <p className="font-mono text-sm">This takes about half a minute.</p>}
      {problem && <p className="font-mono text-sm text-[var(--ember)]">{problem}</p>}
    </div>
  );
}
