module.exports = function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, description: "Method not allowed" });
  }
  return res.status(200).json({
    ok: true,
    service: "Telegram Bot API reverse proxy",
    status: "running",
    version: "2.0.0"
  });
};
