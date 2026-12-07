"use client";

import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { saveLink } from "./actions";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="brut-button" disabled={pending}>
      {pending ? "Reading…" : "Save"}
    </button>
  );
}

function Status() {
  const { pending } = useFormStatus();
  return pending ? <p className="font-mono text-sm">Reading the recipe and skipping the life story…</p> : null;
}

/** Paste box: saves as soon as a link is pasted, shared in, or sent by the bookmark button. */
export function PasteForm({ shared }: { shared: string }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (shared) form.current?.requestSubmit();
  }, [shared]);

  return (
    <form ref={form} action={saveLink} className="flex flex-col gap-3">
      <label htmlFor="url" className="font-mono text-sm uppercase">
        Paste a recipe link
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="url"
          name="url"
          type="url"
          inputMode="url"
          required
          autoFocus
          defaultValue={shared}
          placeholder="https://…"
          className="brut-input flex-1"
          onPaste={(e) => {
            const text = e.clipboardData.getData("text").trim();
            if (/^https?:\/\//.test(text)) {
              e.preventDefault();
              e.currentTarget.value = text;
              form.current?.requestSubmit();
            }
          }}
        />
        <SubmitButton />
      </div>
      <Status />
    </form>
  );
}
