const pendingKey = "split-drive-redirect";
const callbackQuery = "?drive_callback=1";
const invalid = "Google の認証を確認できませんでした。もう一度お試しください。";

export function redirectToDrive(clientId: string, scope: string, expected?: { id: string; email: string }) {
  const state = crypto.randomUUID();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: new URL(import.meta.env.BASE_URL + callbackQuery, location.origin).href,
    response_type: "token",
    scope,
    state,
    ...(expected?.email ? { login_hint: expected.email } : { prompt: "select_account" }),
  }).toString();
  sessionStorage.setItem(pendingKey, JSON.stringify({
    state, created: Date.now(), account: expected?.id ?? null,
    page: new URLSearchParams(location.search).get("page"),
  }));
  location.assign(url);
}

// Consume the fragment before Supabase Auth or the router can read it.
function readCallback() {
  if (typeof location === "undefined" || location.search !== callbackQuery) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname);
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) ?? "null");
    if (!pending?.state || pending.state !== params.get("state")) return { error: invalid };
    sessionStorage.removeItem(pendingKey);
    if (!(Date.now() - pending.created < 600_000)) return { error: invalid };
    if (pending.page)
      history.replaceState(null, "", "?" + new URLSearchParams({ page: pending.page }));
    if (params.has("error")) return { error: "Google の認証が完了しませんでした。" };
    return {
      account: pending.account as string | null,
      response: {
        access_token: params.get("access_token") ?? "",
        expires_in: params.get("expires_in") ?? "",
        scope: params.get("scope") ?? "",
      },
    };
  } catch {
    return { error: invalid };
  }
}

let result = readCallback();
export const returningFromDrive = !!result;
export function takeDriveCallback() {
  const value = result;
  result = null;
  return value;
}
