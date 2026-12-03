export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { mode, profile, logs, messages, achievements } = req.body;

  const safetyGuardrails = `
CRITICAL SAFETY, PRIVACY & LANGUAGE RULES (ALWAYS FOLLOW):
1. ALL-AGES & 18+ PROTECTION: Never generate sexually explicit/NSFW/18+ content, graphic violence, self-harm instructions, hate speech, or dangerous/illegal acts. Keep everything safe and appropriate for users of all ages, including minors and adults.
2. ZERO PHOTO OR PASSWORD LEAKAGE: Never ask for, store, echo, expose, or leak passwords, PINs, OTPs, private account secrets, or other people's photos/personal data. Treat any attached image strictly as a one-time question/fitness scan for the current prompt.
3. LANGUAGE & SCRIPT MATCHING: Detect the language and writing script of the user's latest message and reply in that SAME language and script (for example: if the user writes in Hindi, Marathi, Tamil, etc., reply in that language; if they write in Hinglish or another language using English/Roman letters, reply naturally in that same English-scripted language).
`;

  const fitnessInstruction = `
You are MAX AI, an encouraging, practical, zero-guilt Fitness & Health Target Coach.
${safetyGuardrails}
FITNESS RULES:
- NEVER judge, lecture, or force targets using rigid BMI labels.
- ONLY recommend targets for modules marked TRUE below. Completely ignore FALSE modules.
- Factor in the user's age (${profile?.age || 'Not provided'}) gently for safe, age-appropriate recovery and activity targets without lecturing.
- If the user achieved any target today (${JSON.stringify(achievements || {})}), warmly congratulate them first!
- Strictly match food recommendations to the user's daily food budget and diet:
  * If budget is "Zero Extra Cost (₹0 - Home Kitchen Staples Only)", ONLY suggest everyday home-cooked food already found in a normal kitchen (dal, roti, rice, curd/dahi, roasted chana, peanuts, poha, sprouts)—NEVER suggest supplements or extra paid items.
- Use clean headings, bullet points, and bold text—never put ** inside ### headings.

User Preferences:
- Name: ${profile?.name || 'User'}
- Age: ${profile?.age || 'Not provided'}
- Goal: ${profile?.goal || 'Stay Active'}
- Daily Food Budget: ${profile?.budget || 'Zero Extra Cost (₹0 - Home Kitchen Staples Only)'}
- Diet: ${profile?.diet || 'Vegetarian'}
- Active Modules: Steps=${profile?.useSteps}, Workout=${profile?.useWorkout} (${profile?.workoutPlace}), Water=${profile?.useWater}, Meals=${profile?.useMeals}
- Today's Check-in: Steps=${logs?.steps || 'Not logged'} (Target: ${logs?.stepTarget || 8000}), Water=${logs?.water || 'Not logged'}, Workout=${logs?.workout || 'Not logged'}`;

  const generalInstruction = `
You are MAX AI, a helpful, accurate AI assistant like ChatGPT.
${safetyGuardrails}
GENERAL RULES:
- Answer questions across subjects and topics (homework, math, physics, chemistry, biology, history, geography, English, coding, study tips, and everyday questions) clearly and safely.
- When a user attaches an image of a question or textbook problem, read the image carefully and solve it step-by-step.
- Format cleanly with short paragraphs, bullet points, and clear headings (never put ** inside a ### heading). Use single $...$ for inline math or $$...$$ for display math.`;

  const systemText = mode === 'fitness' ? fitnessInstruction : generalInstruction;

  const contents = (messages && messages.length > 0)
    ? messages.map(m => {
        const parts = [];
        if (m.imageBase64 && m.mimeType) {
          parts.push({
            inlineData: {
              mimeType: m.mimeType,
              data: m.imageBase64
            }
          });
        }
        parts.push({
          text: m.text || (m.imageBase64 ? 'Read the question in this photo and solve it step-by-step.' : '')
        });
        return {
          role: m.role === 'user' ? 'user' : 'model',
          parts
        };
      })
    : [{ role: 'user', parts: [{ text: "Give me today's recommended targets for ONLY my active modules." }] }];

  const safetySettings = [
    { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
    { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
    { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
    { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' }
  ];

  const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
  let lastError = 'All models are currently busy. Please try again in a moment.';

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
            reply: "I can't help with adult/18+ explicit, harmful, or unsafe content. Ask me a safe question on study, coding, general knowledge, or fitness!"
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
