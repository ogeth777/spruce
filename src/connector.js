// Ключ к внешнему сервису никогда не попадает в Sprite.
// Агент зовёт gateway Sprites, а gateway подставляет креденшл, который
// хранится в организации. Отсюда два следствия:
//   1. В коде и в env нет токенов — только provider и ID соединения.
//   2. В запросе нет заголовка Authorization: gateway знает, кто зовёт.
//
// Базовый URL gateway зависит от версии Sprites:
//   Sprites 2 -> http://sprite.internal/v1/gateway
//   Sprites 1 -> https://api.sprites.dev/v1/gateway
// Путь дальше одинаковый: /<provider>/<connection_id>/<path>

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
      "User-Agent": "yolka-hackmas-agent/1.0",
      Accept: "application/json",
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

// Универсальный вызов коннектора. Пробует базовые URL по очереди и возвращает
// первый успешный ответ, чтобы агент работал и на Sprites 1, и на Sprites 2.
export async function callConnector(provider, connectionId, path, init = {}, timeoutMs = 20000) {
  if (!provider || !connectionId) {
    throw new Error("CONNECTOR_PROVIDER и CONNECTOR_ID не заданы");
  }

  const candidates = bases().map((base) => joinUrl(base, provider, connectionId, path));
  let lastError = null;

  for (const url of candidates) {
    try {
      const result = await tryFetch(url, init, timeoutMs);
      if (result.ok) {
        return { url, ...result, json: safeJson(result.text) };
      }
      // 401/403/404 от gateway — это ответ про политику или путь, а не про
      // неправильный базовый URL. Прекращаем перебор и отдаём причину.
      if (result.status >= 400 && result.status < 500) {
        return { url, ...result, json: safeJson(result.text) };
      }
      lastError = new Error(`HTTP ${result.status}: ${result.text.slice(0, 400)}`);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("gateway недоступен");
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
