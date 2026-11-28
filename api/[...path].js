const { Readable } = require("node:stream");

const ALLOWED_METHODS = new Set(["GET", "POST"]);
const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
  "content-encoding"
]);

module.exports = async function handler(req, res) {
  if (!ALLOWED_METHODS.has(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({
      ok: false,
      description: "Method not allowed"
    });
  }

  const configuredSecret = process.env.PROXY_SECRET;
  if (configuredSecret) {
    const suppliedSecret = req.headers["x-proxy-secret"];
    if (suppliedSecret !== configuredSecret) {
      return res.status(401).json({
        ok: false,
        description: "Unauthorized"
      });
    }
  }

  try {
    const incoming = new URL(req.url, "https://vercel.internal");
    // Rewrites map /bot<TOKEN>/<method> to /api/bot<TOKEN>/<method>.
    const path = incoming.pathname.replace(/^\\/api(?=\\/bot)/, "");
    const match = path.match(/^\\/bot([0-9]+:[A-Za-z0-9_-]+)\\/([A-Za-z0-9_]+)$/);

    if (!match) {
      return res.status(400).json({
        ok: false,
        description: "Expected /bot<TOKEN>/<method>"
      });
    }

    const token = match[1];
    const method = match[2];
    const target = `https://api.telegram.org/bot${token}/${method}${incoming.search}`;

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      const lower = name.toLowerCase();
      if (
        value === undefined ||
        HOP_BY_HOP_HEADERS.has(lower) ||
        lower === "x-proxy-secret"
      ) continue;

      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }

    const options = {
      method: req.method,
      headers,
      redirect: "manual"
    };

    if (req.method === "POST") {
      options.body = Readable.toWeb(req);
      options.duplex = "half";
    }

    const upstream = await fetch(target, options);
    res.statusCode = upstream.status;

    upstream.headers.forEach((value, name) => {
      if (!HOP_BY_HOP_HEADERS.has(name.toLowerCase())) {
        res.setHeader(name, value);
      }
    });

    if (!upstream.body) return res.end();
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (error) {
    console.error("Telegram upstream error:", error && error.message);
    if (!res.headersSent) {
      return res.status(502).json({
        ok: false,
        description: "Telegram upstream request failed"
      });
    }
    res.end();
  }
};
