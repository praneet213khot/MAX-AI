export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { mode = "chat", prompt = "", imageBase64 = "", imageMimeType = "image/jpeg" } = req.body || {};

    if (!prompt.trim() && !imageBase64) {
      return res.status(400).json({ error: "Sawal ya image zaroori hai." });
    }

    // 1. Image Generation
    if (mode === "image") {
      if (process.env.GEMINI_API_KEY) {
        const imgRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${process.env.GEMINI_API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              instances: [{ prompt: prompt.trim() }],
              parameters: { sampleCount: 1 },
            }),
          }
        );
        const imgData = await imgRes.json();
        const b64 = imgData?.predictions?.[0]?.bytesBase64Encoded;
        if (imgRes.ok && b64) {
          return res.status(200).json({
            type: "image",
            imageUrl: `data:image/png;base64,${b64}`,
          });
        }
      }

      return res.status(200).json({
        type: "image",
        imageUrl: `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.trim())}?nologo=true`,
      });
    }

    // 2. Image / Question Solving (Vision)
    if (imageBase64) {
      if (process.env.GEMINI_API_KEY) {
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt.trim() || "Is image mein jo question ya content hai uska clear jawab do." },
                    { inline_data: { mime_type: imageMimeType, data: imageBase64 } },
                  ],
                },
              ],
            }),
          }
        );
        const gData = await gRes.json();
        const reply = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (gRes.ok && reply) {
          return res.status(200).json({ type: "text", reply });
        }
      }

      if (process.env.GROQ_API_KEY) {
        const qRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          },
          body: JSON.stringify({
            model: "meta-llama/llama-4-scout-17b-16e-instruct",
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: prompt.trim() || "Is image ke question ko solve karo." },
                  { type: "image_url", image_url: { url: `data:${imageMimeType};base64,${imageBase64}` } },
                ],
              },
            ],
          }),
        });
        const qData = await qRes.json();
        const reply = qData?.choices?.[0]?.message?.content;
        if (qRes.ok && reply) {
          return res.status(200).json({ type: "text", reply });
        }
      }
    }

    // 3. Text Chat (Active models, avoiding deprecated llama-3.3-70b-versatile issues)
    if (process.env.GROQ_API_KEY) {
      const cRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: "llama-3.1-8b-instant",
          messages: [
            { role: "system", content: "You are MAX AI, a helpful and direct assistant." },
            { role: "user", content: prompt.trim() },
          ],
        }),
      });
      const cData = await cRes.json();
      const reply = cData?.choices?.[0]?.message?.content;
      if (cRes.ok && reply) {
        return res.status(200).json({ type: "text", reply });
      }
    }

    if (process.env.GEMINI_API_KEY) {
      const fRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt.trim() }] }],
          }),
        }
      );
      const fData = await fRes.json();
      const reply = fData?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (fRes.ok && reply) {
        return res.status(200).json({ type: "text", reply });
      }
    }

    return res.status(500).json({ error: "AI response nahi aa paya. GROQ_API_KEY / GEMINI_API_KEY check karo." });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Chat server error" });
  }
}
