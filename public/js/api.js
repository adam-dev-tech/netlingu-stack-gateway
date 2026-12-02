const assetVersion = new URL(import.meta.url).searchParams.get("v") || "dev";
const { handleLocal, overlayLocal, setLocalMode, isLocalMode } = await import(
  `./local-api.js?v=${assetVersion}`
);

let csrfToken = "";

export function setCsrfToken(token) {
  csrfToken = token || "";
}

function pathnameOf(path) {
  const index = path.indexOf("?");
  return index === -1 ? path : path.slice(0, index);
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  headers.set("accept-language", window.NetlinguI18n?.locale || "en");
  let body = options.body;
  const pathname = pathnameOf(path);

  if (body && !(body instanceof FormData) && typeof body !== "string") {
    headers.set("content-type", "application/json");
    body = JSON.stringify(body);
  }
  if (!["GET", "HEAD"].includes(method) && csrfToken) {
    headers.set("x-csrf-token", csrfToken);
  }

  // Guests keep every progress endpoint in this browser. Content endpoints
  // still reach the server and are decorated with local progress afterwards.
  if (pathname !== "/api/me" && isLocalMode()) {
    const local = await handleLocal(path, method, options.body);
    if (local.handled) return local.data;
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    body,
    credentials: "same-origin",
  });

  let data = null;
  if (response.status !== 204) {
    data = await response.json().catch(() => null);
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      !isLocalMode() &&
      window.location.pathname !== "/"
    ) {
      window.location.assign("/");
    }
    const error = new Error(
      (data && data.error) || `Request failed (${response.status})`,
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }

  if (pathname === "/api/me") {
    setLocalMode(Boolean(data && data.user && data.user.guest));
    return data;
  }

  if (isLocalMode()) {
    return overlayLocal(path, data);
  }

  return data;
}
