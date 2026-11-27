export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** JSON fetch with retries on 5xx / network errors (exponential backoff). */
export async function fetchJson<T>(url: string, init: RequestInit = {}, retries = 0, backoffMs = 200): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init.headers }, signal: AbortSignal.timeout(10000) });
      if (res.status >= 500 && attempt < retries) throw new HttpError(res.status, 'retryable');
      if (!res.ok) throw new HttpError(res.status, `${init.method ?? 'GET'} ${url} → ${res.status} ${await res.text()}`);
      return (await res.json()) as T;
    } catch (e) {
      const retryable = !(e instanceof HttpError) || e.status >= 500;
      if (!retryable || attempt >= retries) throw e;
      await new Promise((r) => setTimeout(r, backoffMs * 2 ** attempt));
    }
  }
}
