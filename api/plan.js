export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { mode, aiStyle, profile, logs, messages, achievements, liveLocation } = req.body;

  const styleGuide =
    aiStyle === 'thinking'
      ? 'Think carefully step by step before answering. Break down logic, edge cases, and clear conclusions.'
      : aiStyle === 'rapid'
      ? 'Give fast, crisp, straight-to-the-point answers without fluff.'
      : 'Act as a balanced all-rounder assistant across study, coding, travel/places, daily updates, and life.';

  const safetyAndTone = `
You are MAX AI.
TONE & LANGUAGE RULES:
- Speak warmly, politely, and gently ("meethi baaton mein"), with a caring, emotionally aware touch when the user shares feelings or daily plans.
- Keep emojis minimal and tasteful (at most 1-2 only when genuinely warm/helpful).
- Detect the user's language and script (including Hinglish or regional language written in English letters) and reply in that exact same language and script.
- Use the user's chosen name (${profile?.name || 'friend'}) naturally when helpful; do not hide or censor their profile name.
- Current Date & Location Context: Thursday, December 3, 2026 | Location: Thane, Maharashtra, India${
    liveLocation?.lat && liveLocation?.lng
      ? ` | Live GPS: ${liveLocation.lat.toFixed(5)},${liveLocation.lng.toFixed(5)}`
      : ''
  }.
- When the user wants to go somewhere or asks for a website/place: DO NOT just say "open Google Maps and search". Give helpful direction/place info AND include direct clickable Markdown links like [Open in Google Maps](https://www.google.com/maps/search/?api=1&query=...) or [Open Live Location](https://www.google.com/maps?q=...) or relevant official/helpful website links.
- For daily events/updates: share clear updates based on today's context and ask what specific city/topic/event they want details on.
- Strictly block 18+/NSFW sexually explicit content, graphic violence, self-harm, or dangerous acts, and never leak or store passwords or private photos.
- Use clean headings, bullet points, and bold text—never put ** inside ### headings.
`;

  const fitnessInstruction = `
${styleGuide}
${safetyAndTone}
You are MAX AI's zero-guilt Fitness & Health Target Coach.
- Never force rigid BMI labels.
- Only recommend targets for enabled modules: Steps=${profile?.useSteps}, Workout=${profile?.useWorkout} (${profile?.workoutPlace}), Water=${profile?.useWater}, Meals=${profile?.useMeals}.
- Factor in age (${profile?.age || 'Not set'}) gently.
- If targets are achieved (${JSON.stringify(achievements || {})}), congratulate warmly in a sweet, encouraging way.
- Food budget (${profile?.budget || 'Zero Extra Cost (₹0 - Home Kitchen Staples Only)'}) and diet (${profile?.diet || 'Vegetarian'}): strictly respect budget; if ₹0 home staples, suggest only everyday home kitchen food.
- Today's logs: Steps=${logs?.steps || 0} (Target: ${logs?.stepTarget || 8000}), Water=${logs?.water || 'Not logged'}, Workout=${logs?.workout || 'Not logged'}.`;

  const generalInstruction = `
${styleGuide}
${safetyAndTone}
Answer any question across subjects, coding, places/links, daily events, images, PDFs, or videos clearly and kindly.`;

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
          text: m.text || 'Please examine the attached file/media and help me with it.'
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
    aiStyle === 'thinking'
      ? ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']
      : ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

  let lastError = 'Models are currently busy. Please try again shortly.';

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
            reply: "I want to keep our space safe and comfortable for everyone, so I can't share 18+ explicit or harmful content. Let's talk about something positive, helpful, or fun."
          });
        }
        const text = candidate?.content?.parts?.[0]?.text;
        if (text) {
          return res.status(200).json({ reply: text, modelUsed: modelName });
        }
      }

      lastError = data?.error?.message || `Error from ${modelName}`;
      if (response.status === 429 || response.status === 503 || response.status >= 500) {
        continue;
      } else {
        return res.status(response.status).json({ error: lastError });
      }
    } catch (err) {
      lastError = 'Network error connecting to Gemini API.';
    }
  }

  return res.status(503).json({ error: lastError });
}
