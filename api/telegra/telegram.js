
import { Readable } from "node:stream";

export const config = {
    api: {
        bodyParser: false,
    },
};

export default async function handler(req, res) {
    const allowedMethods = [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
    ];

    if (!allowedMethods.includes(req.method)) {
        return res.status(405).json({
            ok: false,
            description: "Method not allowed",
        });
    }

    // Optional protection for your private proxy
    const secret = process.env.PROXY_SECRET;

    if (
        secret &&
        req.headers["x-proxy-secret"] !== secret
    ) {
        return res.status(401).json({
            ok: false,
            description: "Unauthorized",
        });
    }

    try {
        const incomingUrl = new URL(
            req.url,
            "https://proxy.local"
        );

        // Expected path:
        // /bot<TOKEN>/<METHOD>

        const match = incomingUrl.pathname.match(
            /^\/bot([0-9]+:[A-Za-z0-9_-]+)\/([A-Za-z0-9_]+)$/
        );

        if (!match) {
            return res.status(400).json({
                ok: false,
                description: "Invalid Telegram Bot API URL",
            });
        }

        const token = match[1];
        const method = match[2];

        const targetUrl =
            `https://api.telegram.org/bot${token}/${method}` +
            incomingUrl.search;

        const headers = new Headers();

        // Forward request headers except hop-by-hop
        // and proxy-specific headers.
        const excludedHeaders = new Set([
            "host",
            "connection",
            "content-length",
            "transfer-encoding",
            "x-proxy-secret",
        ]);

        for (const [key, value] of Object.entries(req.headers)) {
            if (
                value &&
                !excludedHeaders.has(key.toLowerCase())
            ) {
                headers.set(
                    key,
                    Array.isArray(value)
                        ? value.join(", ")
                        : value
                );
            }
        }

        const options = {
            method: req.method,
            headers,
            redirect: "manual",
        };

        if (req.method !== "GET" && req.method !== "HEAD") {
            options.body = Readable.toWeb(req);
            options.duplex = "half";
        }

        const response = await fetch(targetUrl, options);

        res.status(response.status);

        response.headers.forEach((value, key) => {
            if (
                ![
                    "transfer-encoding",
                    "content-encoding",
                    "content-length",
                ].includes(key.toLowerCase())
            ) {
                res.setHeader(key, value);
            }
        });

        if (!response.body) {
            return res.end();
        }

        Readable.fromWeb(response.body).pipe(res);

    } catch (error) {
        console.error("Proxy error:", error);

        if (!res.headersSent) {
            return res.status(502).json({
                ok: false,
                description: "Telegram connection failed",
            });
        }

        res.end();
    }
}
