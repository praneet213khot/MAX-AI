export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { userId, email, upiId, coins } = req.body || {};
    const numCoins = Number(coins);

    if (!userId || !email || !upiId || !Number.isFinite(numCoins) || numCoins < 30) {
      return res.status(400).json({ error: "Minimum 30 coins aur valid UPI ID zaroori hai." });
    }

    const webhookUrl = process.env.WITHDRAW_WEBHOOK_URL;
    if (!webhookUrl) {
      return res.status(500).json({ error: "WITHDRAW_WEBHOOK_URL configure nahi hai." });
    }

    const grossRupees = Number((numCoins / 10).toFixed(2)); // 10 Coins = ₹1
    const userShareRupees = Number((grossRupees * 0.35).toFixed(2)); // 35% user share

    const sheetRes = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        timestamp: new Date().toISOString(),
        userId,
        email,
        upiId: String(upiId).trim(),
        coins: numCoins,
        grossRupees,
        userShareRupees,
        verificationWindow: "12-24 hours",
        status: "PENDING_MANUAL_VERIFY",
      }),
    });

    if (!sheetRes.ok) {
      return res.status(502).json({ error: "Google Sheet webhook error." });
    }

    return res.status(200).json({
      success: true,
      grossRupees,
      userShareRupees,
      message: "Withdraw request Sheet mein log ho gayi! 12–24 ghante mein manual verification ke baad payout hoga.",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Withdraw error" });
  }
}
