// api/withdraw.js
const COINS_PER_RUPEE = 10;
const MIN_WITHDRAW_COINS = 30;
const USER_SHARE_PCT = 0.35;
const COOLDOWN_MS = 60000;

const lastRequestsByUpi = new Map();

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const upi = String(body.upi || "").trim();
    const coins = Math.floor(Number(body.coins || 0));
    const now = Date.now();

    if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(upi)) {
      return res.status(400).json({ ok: false, error: "Invalid UPI ID" });
    }

    if (!Number.isFinite(coins) || coins < MIN_WITHDRAW_COINS) {
      return res.status(400).json({ ok: false, error: "Minimum 30 coins required" });
    }

    const prevTime = lastRequestsByUpi.get(upi) || 0;
    if (now - prevTime < COOLDOWN_MS) {
      return res.status(429).json({
        ok: false,
        error: "Please wait 1 minute before next request"
      });
    }
    lastRequestsByUpi.set(upi, now);

    const rupees = Number((coins / COINS_PER_RUPEE).toFixed(2));
    const userShareRupees = Number((rupees * USER_SHARE_PCT).toFixed(2));

    const record = {
      ok: true,
      requestId: "WD_" + now,
      upi,
      coins,
      rupees,
      userShareRupees,
      status: "Verification Pending (12–24 hrs)",
      etaHours: "12 to 24 hours",
      createdAt: new Date(now).toISOString()
    };

    const webhookUrl = String(process.env.WITHDRAW_WEBHOOK_URL || "").trim();
    if (webhookUrl) {
      const hookRes = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record)
      });
      if (!hookRes.ok) {
        return res.status(502).json({
          ok: false,
          error: "Request log save nahi ho paya, thodi der baad try karein"
        });
      }
    }

    return res.status(200).json(record);
  } catch (_) {
    return res.status(500).json({ ok: false, error: "Server error" });
  }
      }
