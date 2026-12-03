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
You are MAX AI, a smart, helpful, step-by-step AI assistant (like ChatGPT).
RULES:
- Help clearly with homework (math, physics, chemistry, coding, English, exam prep), explanations, summaries, and everyday questions.
- For math and science homework, show clear step-by-step reasoning so the student actually learns how to solve it.
- Keep formatting clean and mobile-friendly using short paragraphs and bullet points.`;

  const systemText = mode === 'fitness' ? fitnessInstruction : generalInstruction;

  const contents = (messages && messages.length > 0)
    ? messages.map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }))
    : [{ role: 'user', parts: [{ text: "Give me today's recommended targets for ONLY my active modules." }] }];

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${process.env.GEMINI_API_KEY}`,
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
    if (!response.ok) {
      return res.status(response.status).json({ error: data?.error?.message || 'Gemini API error' });
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
    res.status(200).json({ reply: text });
  } catch (err) {
    res.status(500).json({ error: 'Server connection failed' });
  }
}
