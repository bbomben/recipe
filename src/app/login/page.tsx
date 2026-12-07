import { sendMagicLink } from "./actions";

// Per-user pages render on request.
export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; next?: string }>;
}) {
  const { sent, error, next } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <h1 className="text-6xl font-black uppercase tracking-tight">Saltbox</h1>
      <p className="text-lg">Paste a recipe link. Keep only what matters.</p>
      {sent ? (
        <p className="brut-box bg-[var(--butter)] p-4 font-mono">
          Check your email for a sign-in link.
        </p>
      ) : (
        <form action={sendMagicLink} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={next ?? "/"} />
          <label htmlFor="email" className="font-mono text-sm uppercase">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className="brut-input"
            placeholder="you@example.com"
          />
          <button type="submit" className="brut-button">
            Send me a sign-in link
          </button>
          {error && (
            <p className="font-mono text-sm text-[var(--ember)]">
              Something went wrong. Please try again.
            </p>
          )}
        </form>
      )}
    </main>
  );
}
