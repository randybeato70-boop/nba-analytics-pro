"use client";

import { IconAlert } from "./icons";

export default function ErrorFallback({
  error,
  onRetry,
  compact = false,
}: {
  error?: unknown;
  onRetry: () => void;
  compact?: boolean;
}) {
  const detail = error instanceof Error && error.message ? error.message : null;
  return (
    <div className={`flex flex-col items-center justify-center px-4 text-center ${compact ? "py-8" : "min-h-[70vh] py-12"}`}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/10 text-orange-400">
        <IconAlert size={24} />
      </div>
      <h1 className="text-lg font-extrabold text-slate-100 sm:text-xl">Algo salió mal al cargar la app</h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        La conexión o los datos de un partido se interrumpieron. Tu información sigue intacta; puedes reintentar sin perder el estado.
      </p>
      {detail && (
        <p className="mt-3 max-w-md break-words rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-500">
          {detail}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-orange-400"
        >
          Reintentar
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
        >
          Recargar página
        </button>
      </div>
    </div>
  );
}
