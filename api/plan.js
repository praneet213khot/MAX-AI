export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { mode, aiStyle, profile, logs, messages, achievements, liveLocation, includeLocation, nameDeleted } = req.body;

  const userNameRule = nameDeleted
    ? 'The user has deleted their saved name. Do NOT call them by any previous name until they share a new one.'
    : `Remember and use the user's saved name (${profile?.name || 'Praneet'}) naturally when helpful. Keep using this name until the user explicitly asks to delete/forget their name.`;

  const styleGuide =
    aiStyle === 'thinking'
      ? 'Think carefully through each step, explain the reasoning clearly, and present a well-structured answer.'
      : aiStyle === 'rapid'
      ? 'Be super fast, crisp, and direct. Short points, zero fluff.'
      : 'Give clear, well-organized, smart answers across study, coding, fitness, and daily life.';

  const locationRule =
    includeLocation && liveLocation?.lat && liveLocation?.lng
      ? `The user explicitly asked about location/travel/nearby places. Current GPS: ${liveLocation.lat.toFixed(5)}, ${liveLocation.lng.toFixed(5)}. Give helpful route/place info and clickable Google Maps links.`
      : `Do NOT mention GPS coordinates, latitude/longitude, or Google Maps unless the user specifically asks about location, directions, travel, or nearby places.`;

  const safetyAndTone = `
You are MAX AI.
TONE, FORMAT & SAFETY RULES:
- ${userNameRule}
- Speak warmly, politely, and naturally ("meethi baaton mein") like a friendly assistant. Keep emojis light and clean.
- Match the user's exact language and script (Hindi, Marathi, English, or Hinglish/Romanized regional language).
- Today's date: Thursday, December 3, 2026 (Panvel, Maharashtra, India). For real-time breaking news or local event schedules, share what is known and note when live local verification is needed rather than guessing blindly.
- ${locationRule}
- Never generate 18+/NSFW sexually explicit content, graphic violence, self-harm, or unsafe advice, and never leak or store passwords or private photos.
- Structure answers neatly with clear headings, short paragraphs, and bullet points (never put ** inside ### headings). Use $...$ for inline math and $$...$$ for display math.
`;

  const fitnessInstruction = `
${styleGuide}
${safetyAndTone}
You are MAX AI's zero-guilt Fitness & Budget Coach.
- Never force rigid BMI labels.
- Only recommend targets for enabled modules: Steps=${profile?.useSteps}, Workout=${profile?.useWorkout} (${profile?.workoutPlace}), Water=${profile?.useWater}, Meals=${profile?.useMeals}.
- Factor in age (${profile?.age || 'Not set'}) gently.
- Budget (${profile?.budget || 'Zero Extra Cost (₹0 - Home Kitchen Staples Only)'}) and diet (${profile?.diet || 'Vegetarian'}): strictly respect budget; if ₹0 home staples, suggest only everyday home kitchen food.
- Logs: Steps=${logs?.steps || 0} (Target: ${logs?.stepTarget || 8000}), Water=${logs?.water || 'Not logged'}, Workout=${logs?.workout || 'Not logged'}.`;

  const generalInstruction = `
${styleGuide}
${safetyAndTone}
Answer any question clearly, smartly, and with great formatting.`;

  const systemText = mode === 'fitness' ? fitnessInstruction : generalInstruction;

  const contents = (messages && messages.length > 0)
    ? messages.map(m => {
        const parts = [];
        if (m.attachments && Array.isArray(m.attachments)) {
          for (const att of m.attachments) {
            if (att.base64 && att.mimeType) {
              parts.push({
                inlineData: {
                  mimeType: att.mimeType,
                  data: att.base64
                }
              });
            }
          }
        }
        parts.push({
          text: m.text || 'Please help with the attached file.'
        });
        return {
          role: m.role === 'user' ? 'user' : 'model',
          parts
        };
      })
    : [{ role: 'user', parts: [{ text: "Give today's recommended targets for active modules." }] }];

  const safetySettings = [
    { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
    { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
    { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
    { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' }
  ];

  const modelsToTry =
    aiStyle === 'rapid'
      ? ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']
      : aiStyle === 'thinking'
      ? ['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-4-hydrogen']
      : ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-3.8-flash', 'gemini-4-hydrogen'];

  let lastError = 'All models hit quota or are temporarily busy. Check AI Studio quota or add a fresh GEMINI_API_KEY in Vercel.';

  for (const modelName of modelsToTry) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemText }] },
            contents,
            safetySettings
          }),
        }
      );
      const data = await response.json();

      if (response.ok) {
        const candidate = data?.candidates?.[0];
        if (candidate?.finishReason === 'SAFETY') {
          return res.status(200).json({
            reply: "I want to keep things safe and comfortable for everyone, so I can't share 18+ explicit or harmful content. Let's chat about something positive or helpful."
          });
        }
        const text = candidate?.content?.parts?.[0]?.text;
        if (text) {
          return res.status(200).json({ reply: text, modelUsed: modelName });
        }
      }

      lastError = data?.error?.message || `Error from ${modelName}`;
      if (response.status === 429 || response.status === 503 || response.status >= 500 || /quota|rate limit/i.test(lastError)) {
        continue;
      } else {
        return res.status(response.status).json({ error: lastError });
      }
    } catch (err) {
      lastError = 'Network error connecting to Gemini API.';
    }
  }

  return res.status(429).json({
    error: `Daily API quota reached on current models (${lastError}).`
  });
}
