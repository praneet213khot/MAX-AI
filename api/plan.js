export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { profile, logs } = req.body;
  const prompt = `
You are a practical, zero-guilt AI Fitness & Health Target Advisor.
RULES:
- NEVER judge, lecture, or force targets using rigid BMI labels.
- ONLY recommend targets for modules marked TRUE below. Completely ignore FALSE modules.
- Strictly match food recommendations to the user's daily food budget and diet using affordable local staples.
- Keep output short, encouraging, and formatted as clear bullet points for a mobile screen.

User Setup (Saved Preferences):
- Goal: ${profile.goal}
- Daily Food Budget: ${profile.budget}
- Diet: ${profile.diet}
- Active Modules: Steps=${profile.useSteps}, Workout=${profile.useWorkout} (${profile.workoutPlace}), Water=${profile.useWater}, Meals=${profile.useMeals}

Today's Optional Check-in:
- Steps logged: ${logs.steps || 'Not logged yet'}
- Water logged: ${logs.water || 'Not logged yet'}
- Workout status: ${logs.workout || 'Not logged yet'}

Give today's recommended targets and affordable meal/action ideas for ONLY the active modules.`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'Could not generate targets.';
    res.status(200).json({ reply: text });
  } catch (err) {
    res.status(500).json({ error: 'API request failed' });
  }
}
