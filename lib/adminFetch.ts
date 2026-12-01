/**
 * Browser helper for host-only POSTs. Tries without a passcode first (none may be configured);
 * on 401 asks for it once, remembers it for this tab, and retries.
 */
export async function adminFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const withCode = (code: string) => fetch(url, { ...init, method: init.method ?? "POST", headers: { ...(init.headers as Record<string, string>), "x-admin-passcode": code } });
  let code = "";
  try { code = sessionStorage.getItem("host-passcode") ?? ""; } catch { /* storage unavailable */ }
  let res = await withCode(code);
  if (res.status !== 401) return res;
  code = window.prompt("Host passcode") ?? "";
  if (!code) return res;
  res = await withCode(code);
  if (res.ok) try { sessionStorage.setItem("host-passcode", code); } catch { /* ignore */ }
  return res;
}
