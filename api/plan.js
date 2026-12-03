export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { mode, profile, logs, messages } = req.body;

  const fitnessInstruction = `
You are MAX AI, an encouraging, practical, zero-guilt Fitness & Health Target Coach.
RULES:
- NEVER judge, lecture, or force targets using rigid BMI labels.
- ONLY recommend targets for modules marked TRUE below. Completely ignore FALSE modules.
- Strictly match food recommendations to the user's daily food budget and diet:
  * If budget is "Zero Extra Cost (₹0 - Home Kitchen Staples Only)", ONLY suggest everyday home-cooked food already found in a normal kitchen (dal, roti, rice, curd/dahi, roasted chana, peanuts, poha, sprouts)—NEVER suggest supplements or extra paid items.
- Keep responses concise, structured, and easy to read on a phone screen.

User Preferences:
- Goal: ${profile?.goal || 'Stay Active'}
- Daily Food Budget: ${profile?.budget || 'Zero Extra Cost (₹0 - Home Kitchen Staples Only)'}
- Diet: ${profile?.diet || 'Vegetarian'}
- Active Modules: Steps=${profile?.useSteps}, Workout=${profile?.useWorkout} (${profile?.workoutPlace}), Water=${profile?.useWater}, Meals=${profile?.useMeals}
- Today's Optional Check-in: Steps=${logs?.steps || 'Not logged'}, Water=${logs?.water || 'Not logged'}, Workout=${logs?.workout || 'Not logged'}`;

  const generalInstruction = `
You are MAX AI, a comprehensive, helpful AI assistant like ChatGPT.
RULES:
- Answer questions across ALL topics and subjects (homework, math, physics, chemistry, biology, history, geography, English, programming/coding, general knowledge, study tips, explanations, and everyday questions).
- When a user scans or uploads an image of a question or textbook problem, read the image carefully, state or solve the question clearly step-by-step, and explain the concept so they learn it easily.
- Never refuse normal educational or general queries; if something is slightly ambiguous, give the most helpful answer first and offer quick follow-ups.`;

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

  // Try free-tier models in order so a temporary spike on one doesn't block your answer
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
            contents
          }),
        }
      );
      const data = await response.json();

      if (response.ok) {
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          return res.status(200).json({ reply: text, modelUsed: modelName });
        }
      }

      lastError = data?.error?.message || `Error from ${modelName}`;
      // Retry next model if high demand / rate-limited / temporary error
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
