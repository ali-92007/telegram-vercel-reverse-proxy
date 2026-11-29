[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/YOUR_USERNAME/telegram-vercel-reverse-proxy)
# Telegram Bot API Reverse Proxy for Vercel (v2)

This version uses a single fixed Vercel function (`api/proxy.js`) and a rewrite from `/bot/...` to that function. It avoids catch-all function routing.

## Deploy
- Import this project into Vercel.
- Framework Preset: Other.
- Root Directory: project root.
- Build Command and Output Directory: leave unset/default.
- Optional but strongly recommended: set `PROXY_SECRET` in Environment Variables, then redeploy.

## Test
Health:
`https://YOUR-PROJECT.vercel.app/api/health`

Telegram:
`https://YOUR-PROJECT.vercel.app/bot<BOT_TOKEN>/getMe`

If `PROXY_SECRET` is set, send header `X-Proxy-Secret: YOUR_SECRET`.

Example:
```bash
curl 'https://YOUR-PROJECT.vercel.app/bot<BOT_TOKEN>/getMe' \
  -H 'X-Proxy-Secret: YOUR_SECRET'
```

## Notes
- Tokens are supplied per request; no bot token is stored in Vercel environment variables.
- Supports GET/POST and streams request/response bodies.
- Vercel request-size and execution-duration limits still apply.
- Do not expose this proxy without authentication. Anyone with access to it and a bot token can operate that bot.
- A successful Vercel deployment does not guarantee that Vercel can connect to api.telegram.org.
