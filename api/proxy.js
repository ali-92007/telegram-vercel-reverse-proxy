const { Readable } = require("node:stream");

const BLOCKED_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "content-encoding",
  "x-proxy-secret"
]);

module.exports = async function handler(req, res) {
  /*
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({
      ok: false,
      description: "Only GET and POST are supported"
    });
  }
  */

  const secret = process.env.PROXY_SECRET;
  if (secret && req.headers["x-proxy-secret"] !== secret) {
    return res.status(401).json({
      ok: false,
      description: "Unauthorized"
    });
  }

  try {
    let path = req.query.telegramPath;

    if (Array.isArray(path)) path = path.join("/");
    if (typeof path !== "string") path = "";

    // Expected rewritten value: bot<TOKEN>/<method>
    const match = path.match(/^(file\/)?bot([0-9]+:[A-Za-z0-9_-]+)\/([A-Za-z0-9_]+)$/);

    if (!match) {
      return res.status(400).json({
        ok: false,
        description: "Invalid Telegram API path",
        receivedPath: path
      });
    }

    const token = match[1];
    const method = match[2];

    // Keep all query parameters except the internal rewrite parameter.
    const query = new URL(req.url, "https://vercel.internal").searchParams;
    query.delete("telegramPath");

    const queryString = query.toString();
    const targetUrl =
      `https://api.telegram.org/bot${token}/${method}` +
      (queryString ? `?${queryString}` : "");

    const headers = new Headers();

    for (const [name, value] of Object.entries(req.headers)) {
      const lower = name.toLowerCase();
      if (value === undefined || BLOCKED_HEADERS.has(lower)) continue;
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

    const upstream = await fetch(targetUrl, options);
    res.statusCode = upstream.status;

    upstream.headers.forEach((value, name) => {
      if (![
        "transfer-encoding",
        "content-length",
        "content-encoding",
        "connection"
      ].includes(name.toLowerCase())) {
        res.setHeader(name, value);
      }
    });

    if (!upstream.body) return res.end();
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (error) {
    console.error("Telegram proxy error:", error && error.message);
    if (!res.headersSent) {
      return res.status(502).json({
        ok: false,
        description: "Upstream request failed"
      });
    }
    res.end();
  }
};
