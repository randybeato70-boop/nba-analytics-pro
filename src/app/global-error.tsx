"use client";

import ErrorFallback from "@/components/nba/ErrorFallback";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="es" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        <ErrorFallback error={error} onRetry={retry} />
      </body>
    </html>
  );
}
