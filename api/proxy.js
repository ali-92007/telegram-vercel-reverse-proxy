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
  "x-proxy-secret",
]);

module.exports = async function handler(req, res) {
  const secret = process.env.PROXY_SECRET;
  if (secret && req.headers["x-proxy-secret"] !== secret) {
    return res.status(401).json({ ok: false, description: "Unauthorized" });
  }

  try {
    let path = req.query.telegramPath;
    if (Array.isArray(path)) path = path.join("/");
    if (typeof path !== "string") path = "";
    path = path.replace(/^\/+|\/+$/g, "");

    const match = path.match(
      /^(?:(?<file>file)\/)?bot(?<token>[0-9]+:[A-Za-z0-9_-]+)\/(?<rest>.+)$/
    );

    if (!match || !match.groups) {
      return res.status(400).json({
        ok: false,
        description: "Invalid Telegram API path",
        receivedPath: path,
      });
    }

    const isFile = Boolean(match.groups.file);
    const token  = match.groups.token;
    const rest   = match.groups.rest;

    const query = new URL(req.url, "https://vercel.internal").searchParams;
    query.delete("telegramPath");
    const queryString = query.toString();
    const suffix = queryString ? `?${queryString}` : "";

    const targetUrl = isFile
      ? `https://api.telegram.org/file/bot${token}/${rest}${suffix}`
      : `https://api.telegram.org/bot${token}/${rest}${suffix}`;

    console.log("Proxy →", targetUrl.replace(token, "<TOKEN>"));

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      const lower = name.toLowerCase();
      if (value === undefined || BLOCKED_HEADERS.has(lower)) continue;
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }

    const options = {
      method: req.method,
      headers,
      redirect: "manual",
    };

    if (["POST", "PUT", "PATCH"].includes(req.method)) {
      options.body = Readable.toWeb(req);
      options.duplex = "half";
    }

    const upstream = await fetch(targetUrl, options);

    res.statusCode = upstream.status;
    upstream.headers.forEach((value, name) => {
      const lower = name.toLowerCase();
      if (
        ["transfer-encoding", "content-length", "content-encoding", "connection"].includes(lower)
      ) {
        return;
      }
      res.setHeader(name, value);
    });

    if (!upstream.body) return res.end();

    Readable.fromWeb(upstream.body).pipe(res);
  } catch (error) {
    console.error("Telegram proxy error:", error && error.message);
    if (!res.headersSent) {
      return res.status(502).json({ ok: false, description: "Upstream request failed" });
    }
    res.end();
  }
};
