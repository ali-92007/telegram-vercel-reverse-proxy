
const { Readable } = require("node:stream");

module.exports = async function handler(req, res) {
    try {
        const secret = process.env.PROXY_SECRET;

        if (
            secret &&
            req.headers["x-proxy-secret"] !== secret
        ) {
            return res.status(401).json({
                ok: false,
                description: "Unauthorized"
            });
        }

        if (!["GET", "POST"].includes(req.method)) {
            return res.status(405).json({
                ok: false,
                description: "Method not allowed"
            });
        }

        const url = new URL(req.url, "https://internal.local");

        const match = url.pathname.match(
            /^\/api\/bot([0-9]+:[A-Za-z0-9_-]+)\/([A-Za-z0-9_]+)$/
        );

        if (!match) {
            return res.status(400).json({
                ok: false,
                description: "Invalid path",
                received: url.pathname
            });
        }

        const [, token, method] = match;

        const target =
            `https://api.telegram.org/bot${token}/${method}` +
            url.search;

        const headers = new Headers();

        for (const [key, value] of Object.entries(req.headers)) {
            if (
                value &&
                ![
                    "host",
                    "connection",
                    "content-length",
                    "transfer-encoding",
                    "x-proxy-secret"
                ].includes(key.toLowerCase())
            ) {
                headers.set(
                    key,
                    Array.isArray(value) ? value.join(", ") : value
                );
            }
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

        const response = await fetch(target, options);

        res.statusCode = response.status;

        response.headers.forEach((value, key) => {
            if (![
                "transfer-encoding",
                "content-length",
                "content-encoding"
            ].includes(key.toLowerCase())) {
                res.setHeader(key, value);
            }
        });

        if (!response.body) {
            return res.end();
        }

        Readable.fromWeb(response.body).pipe(res);

    } catch (error) {
        console.error(error.message);

        return res.status(502).json({
            ok: false,
            description: "Telegram connection failed"
        });
    }
};
