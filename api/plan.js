export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      freeDailyAds: 10,
      proDailyAds: 25,
      proFeeRupees: 15,
      coinsPerRupee: 10,
      minWithdrawCoins: 30,
      userSharePercent: 35,
      verifyHours: "12-24 hours",
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { utr = "" } = req.body || {};
  const cleanUtr = String(utr).trim();

  if (!/^\d{12}$/.test(cleanUtr)) {
    return res.status(400).json({ error: "UTR exact 12 digits ka hona chahiye." });
  }

  return res.status(200).json({
    validFormat: true,
    utr: cleanUtr,
    proDailyAds: 25,
  });
}
