export const config = { runtime: "edge" };

const TARGET_BASE = (process.env.TARGET_DOMAIN || "").replace(/\/$/, "");

const STRIP_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "forwarded",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
]);

function buildTargetUrl(url) {
  const pathStart = url.indexOf("/", 8);
  return pathStart === -1 ? TARGET_BASE + "/" : TARGET_BASE + url.slice(pathStart);
}

function buildForwardHeaders(headers) {
  const out = new Headers();
  let clientIp = null;

  for (const [k, v] of headers) {
    if (STRIP_HEADERS.has(k)) continue;
    if (k.startsWith("x-vercel-")) continue;

    if (k === "x-real-ip") {
      clientIp = v;
      continue;
    }

    if (k === "x-forwarded-for") {
      if (!clientIp) clientIp = v;
      continue;
    }

    out.set(k, v);
  }

  if (clientIp) {
    out.set("x-forwarded-for", clientIp);
  }

  return out;
}

function hasRequestBody(method) {
  return method !== "GET" && method !== "HEAD";
}

export default async function handler(req) {
  if (!TARGET_BASE) {
    return new Response("Misconfigured: TARGET_DOMAIN is not set", { status: 500 });
  }

  try {
    const targetUrl = buildTargetUrl(req.url);
    const method = req.method;
    const headers = buildForwardHeaders(req.headers);

    return await fetch(targetUrl, {
      method,
      headers,
      body: hasRequestBody(method) ? req.body : undefined,
      duplex: "half",
      redirect: "manual",
    });
  } catch (err) {
    console.error("relay error:", err);
    return new Response("Bad Gateway: Tunnel Failed", { status: 502 });
  }
}
