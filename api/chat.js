export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GROQ_API_KEY missing in Vercel Environment Variables' });
  }

  try {
    const { messages, mode, imageBase64 } = req.body || {};

    const systemPrompts = {
      'all-rounder': 'You are MAX AI, a helpful, clear, and concise AI learning & productivity assistant. Format answers cleanly with Markdown and LaTeX ($...$) for math.',
      'coding': 'You are MAX AI Coding Mode. Provide clean, bug-free, production-ready code with brief explanations.',
      'thinking': 'You are MAX AI Deep Reasoning Mode. Think step-by-step, verify calculations, and give thorough, accurate answers.',
      'rapid': 'You are MAX AI Rapid Mode. Give direct, ultra-concise, accurate answers without fluff.'
    };

    const sysMsg = {
      role: 'system',
      content: systemPrompts[mode] || systemPrompts['all-rounder']
    };

    let model = 'llama-3.3-70b-versatile';
    let formattedMessages = [sysMsg, ...(messages || [])];

    if (imageBase64) {
      model = 'meta-llama/llama-4-scout-17b-16e-instruct';
      const lastUserText = (messages && messages.length > 0)
        ? messages[messages.length - 1].content
        : 'Analyze this image and solve any question shown.';

      formattedMessages = [
        sysMsg,
        {
          role: 'user',
          content: [
            { type: 'text', text: lastUserText },
            { type: 'image_url', image_url: { url: imageBase64 } }
          ]
        }
      ];
    }

    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: formattedMessages,
        temperature: mode === 'coding' ? 0.2 : 0.6,
        max_tokens: 2048
      })
    });

    const data = await groqRes.json();

    if (!groqRes.ok) {
      return res.status(groqRes.status).json({
        error: data?.error?.message || 'Groq API error'
      });
    }

    const reply = data?.choices?.[0]?.message?.content || 'No response generated.';
    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
