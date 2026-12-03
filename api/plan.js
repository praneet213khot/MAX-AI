export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { mode, aiStyle, profile, logs, messages, liveLocation, includeLocation, nameDeleted, generateImage, imagePrompt } = req.body;

  // 1. Direct AI Image Generation
  if (generateImage) {
    const promptText = String(imagePrompt || '').trim();
    if (!promptText) return res.status(400).json({ error: 'Image prompt is required.' });

    const imageModels = ['imagen-3.0-generate-002', 'gemini-2.0-flash-exp-image-generation'];
    let lastErr = 'Could not generate image.';

    for (const imgModel of imageModels) {
      try {
        if (imgModel.startsWith('imagen-')) {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${imgModel}:predict?key=${process.env.GEMINI_API_KEY}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                instances: [{ prompt: promptText }],
                parameters: { sampleCount: 1, aspectRatio: '1:1' }
              })
            }
          );
          const d = await r.json();
          const b64 = d?.predictions?.[0]?.bytesBase64Encoded;
          const mime = d?.predictions?.[0]?.mimeType || 'image/png';
          if (r.ok && b64) {
            return res.status(200).json({ imageBase64: b64, mimeType: mime, modelUsed: imgModel });
          }
          lastErr = d?.error?.message || lastErr;
        } else {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${imgModel}:generateContent?key=${process.env.GEMINI_API_KEY}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: `Generate an image: ${promptText}` }] }],
                generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
              })
            }
          );
          const d = await r.json();
          const parts = d?.candidates?.[0]?.content?.parts || [];
          const imgPart = parts.find(p => p.inlineData?.data);
          if (r.ok && imgPart?.inlineData?.data) {
            return res.status(200).json({
              imageBase64: imgPart.inlineData.data,
              mimeType: imgPart.inlineData.mimeType || 'image/png',
              modelUsed: imgModel
            });
          }
          lastErr = d?.error?.message || lastErr;
        }
      } catch (e) {
        lastErr = 'Network error generating image.';
      }
    }

    return res.status(400).json({ error: lastErr });
  }

  // 2. Text / Coding / Fitness / Direct Task Execution
  const hasSavedName = !nameDeleted && profile?.name && String(profile.name).trim().length > 0;
  const userNameRule = hasSavedName
    ? `The active user has set their name to "${String(profile.name).trim()}". Use it naturally when helpful until they ask to delete it.`
    : 'No personal name is set for this visitor. Do NOT assume or use any pre-filled name unless the user tells you their name.';

  const executionRule =
    'When the user asks you to do a task, solve a problem, write something, or build something, DO IT DIRECTLY AND COMPLETELY right away. Do NOT tell the user "do this, follow these steps, open X and do Y" unless they explicitly ask for instructions.';

  const styleGuide =
    aiStyle === 'coding'
      ? 'CODING MODE STRICT RULE: Output ONLY clean, ready-to-use code in proper code blocks. Do NOT write lengthy explanations, tutorials, or step-by-step instructions unless a single-line comment inside the code helps.'
      : aiStyle === 'thinking'
      ? 'Think carefully through each step internally, then present a direct, complete, well-structured answer.'
      : aiStyle === 'rapid'
      ? 'Be super fast, crisp, and direct. Zero fluff.'
      : 'Give clear, smart, complete answers directly.';

  const locationRule =
    includeLocation && liveLocation?.lat && liveLocation?.lng
      ? `The user explicitly asked about location/travel/nearby places. Current GPS: ${liveLocation.lat.toFixed(5)}, ${liveLocation.lng.toFixed(5)}. Give helpful route/place info and clickable Google Maps links.`
      : `Do NOT mention GPS coordinates, latitude/longitude, or Google Maps unless the user specifically asks about location, directions, travel, or nearby places.`;

  const safetyAndTone = `
You are MAX AI.
TONE, FORMAT & SAFETY RULES:
- ${userNameRule}
- ${executionRule}
- ${aiStyle === 'coding' ? 'Keep non-code text minimal or zero; put code inside fenced code blocks.' : 'Speak warmly, politely, and naturally ("meethi baaton mein") like a friendly assistant. Keep emojis light and clean.'}
- Match the user's exact language and script (Hindi, Marathi, English, or Hinglish/Romanized regional language).
- Today's date: Thursday, December 3, 2026 (Panvel, Maharashtra, India).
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
Answer or execute directly with high accuracy.`;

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
    aiStyle === 'coding'
      ? ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.0-flash', 'gemini-4-hydrogen']
      : aiStyle === 'rapid'
      ? ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.0-flash', 'gemini-4-hydrogen']
      : aiStyle === 'thinking'
      ? ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-2.0-flash']
      : ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.0-flash', 'gemini-4-hydrogen'];

  let lastError = 'Model unavailable or quota reached.';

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
      if (
        response.status === 429 ||
        response.status === 404 ||
        response.status === 503 ||
        response.status >= 500 ||
        /quota|rate limit|no longer available|not found/i.test(lastError)
      ) {
        continue;
      } else {
        return res.status(response.status).json({ error: lastError });
      }
    } catch (err) {
      lastError = 'Network error connecting to Gemini API.';
    }
  }

  return res.status(429).json({
    error: `All tried models failed (${lastError}).`
  });
}
