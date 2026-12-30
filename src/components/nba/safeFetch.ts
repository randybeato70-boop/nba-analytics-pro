/**
 * Fetch defensivo para el navegador (compatible con iPhone Safari):
 * - timeout con AbortController + clearTimeout (sin AbortSignal.timeout, no disponible en iOS antiguos)
 * - validación de respuesta HTTP y JSON (nunca devuelve HTML ni undefined)
 * - try/catch completo: nunca lanza excepciones no controladas que tumben la pestaña
 */
export type SafeResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export async function safeFetchJson<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 12000,
): Promise<SafeResult<T>> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      cache: "no-store",
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, error: `Error ${res.status} al consultar ${url.split("?")[0]}` };
    }
    const ctype = res.headers.get("content-type") ?? "";
    if (ctype && !ctype.includes("json")) {
      return { ok: false, error: `Respuesta no válida de ${url.split("?")[0]}` };
    }
    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      return { ok: false, error: `JSON inválido de ${url.split("?")[0]}` };
    }
    if (parsed === null || typeof parsed !== "object") {
      return { ok: false, error: `Respuesta vacía de ${url.split("?")[0]}` };
    }
    return { ok: true, data: parsed as T };
  } catch (e) {
    const msg = e instanceof Error && e.name === "AbortError"
      ? "Tiempo de espera agotado"
      : e instanceof Error ? e.message : "Error de red";
    return { ok: false, error: msg };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Comprueba que un valor sea un array antes de usarlo en render/polling. */
export function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}
