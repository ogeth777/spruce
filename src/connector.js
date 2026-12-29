// The key to an external service never enters the Sprite.
// The agent calls the Sprites gateway, and the gateway injects the
// credential that is stored in the organization. Two consequences:
//   1. There are no tokens in code or env — only provider + connection ID.
//   2. There is no Authorization header in the request: the gateway
//      knows who is calling.
//
// The gateway base URL depends on the Sprites version:
//   Sprites 2 -> http://sprite.internal/v1/gateway
//   Sprites 1 -> https://api.sprites.dev/v1/gateway
// The rest of the path is the same: /<provider>/<connection_id>/<path>

const DEFAULT_BASES = [
  "http://sprite.internal/v1/gateway",
  "https://api.sprites.dev/v1/gateway",
];

export function configuredBase() {
  const explicit = process.env.CONNECTOR_BASE;
  if (explicit) return explicit.replace(/\/+$/, "");
  return "";
}

function bases() {
  const explicit = configuredBase();
  if (explicit) return [explicit];
  return DEFAULT_BASES;
}

function joinUrl(base, provider, connectionId, path) {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${base}/${provider}/${connectionId}${suffix}`;
}

export function connectorStatus() {
  return {
    provider: process.env.CONNECTOR_PROVIDER || null,
    connectionId: process.env.CONNECTOR_ID || null,
    base: configuredBase() || DEFAULT_BASES[0],
    configured: Boolean(process.env.CONNECTOR_PROVIDER && process.env.CONNECTOR_ID),
  };
}

async function tryFetch(url, init, timeoutMs) {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "User-Agent": "spruce-hackmas-agent/1.0",
      Accept: "application/json",
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

// Universal connector call. Tries the base URLs in order and returns the
// first successful response, so the agent works on both Sprites 1 and 2.
export async function callConnector(provider, connectionId, path, init = {}, timeoutMs = 20000) {
  if (!provider || !connectionId) {
    throw new Error("CONNECTOR_PROVIDER and CONNECTOR_ID are not set");
  }

  const candidates = bases().map((base) => joinUrl(base, provider, connectionId, path));
  let lastError = null;

  for (const url of candidates) {
    try {
      const result = await tryFetch(url, init, timeoutMs);
      if (result.ok) {
        return { url, ...result, json: safeJson(result.text) };
      }
      // A 401/403/404 from the gateway means a policy or path problem,
      // not a wrong base URL. Stop trying bases and surface the reason.
      if (result.status >= 400 && result.status < 500) {
        return { url, ...result, json: safeJson(result.text) };
      }
      lastError = new Error(`HTTP ${result.status}: ${result.text.slice(0, 400)}`);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("gateway is unreachable");
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
