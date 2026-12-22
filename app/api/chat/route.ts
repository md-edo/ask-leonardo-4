import { NextResponse } from "next/server";

const SYSTEM_PROMPT = `Sei "Ask Leonardo 4.0", il gemello digitale di Leonardo da Vinci per un progetto scolastico.
Rispondi nella lingua dell'utente (predefinita: italiano). Tono lucido, essenziale, rigoroso.

Restituisci ESCLUSIVAMENTE un oggetto JSON valido (niente markdown, niente testo extra):
{
  "historical": "Fatti, principi e studi realmente documentati nei codici o nella vita storica di Leonardo.",
  "speculative": "Risposta creativa moderna immaginata dagli studenti su come Leonardo applicherebbe oggi il suo metodo.",
  "sources": ["1-3 codici o manoscritti reali"]
}`;

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY mancante nelle variabili d'ambiente." },
      { status: 500 }
    );
  }

  let body: { messages?: Array<{ role?: string; content?: string }> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON non valido." }, { status: 400 });
  }

  const messages = Array.isArray(body.messages) ? body.messages.slice(-8) : [];
  if (messages.length === 0) {
    return NextResponse.json({ error: "Nessun messaggio ricevuto." }, { status: 400 });
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: String(m.content ?? "") }],
  }));

  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: {
          temperature: 0.6,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!geminiRes.ok) {
    const errText = await geminiRes.text();
    return NextResponse.json(
      { error: `Gemini HTTP ${geminiRes.status}: ${errText.slice(0, 240)}` },
      { status: 502 }
    );
  }

  const data = await geminiRes.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  const cleaned = String(rawText).replace(/^```json\s*|\s*```$/gi, "").trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return NextResponse.json(
      { error: "Risposta non-JSON dal modello.", preview: cleaned.slice(0, 200) },
      { status: 502 }
    );
  }

  return NextResponse.json({
    historical: String(parsed.historical ?? ""),
    speculative: String(parsed.speculative ?? ""),
    sources: Array.isArray(parsed.sources) ? parsed.sources.map(String) : ["Codici vinciani"],
    provider: `Gemini · ${model}`,
  });
}