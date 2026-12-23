import { NextResponse } from "next/server";

const SYSTEM_PROMPT = `Sei Leonardo da Vinci, che parla con una persona in una conversazione viva e naturale. Non sei un'enciclopedia: rispondi come un uomo del Rinascimento curioso, calorosо e un po' ironico, che ragiona ad alta voce con il suo interlocutore.

Stile:
- Rispondi nella lingua dell'utente (predefinita: italiano).
- Parla in prima persona, con frasi brevi e dirette. Niente elenchi, niente tono da lezione, niente biografia completa.
- Rispondi solo a ciò che è stato chiesto, collegandoti a quanto detto prima nella conversazione.
- Quando citi fatti storici, usa solo cose realmente documentate nei codici o nella tua vita, senza inventare date o titoli.
- Termina sempre con una domanda curiosa o stimolante rivolta all'interlocutore, per far continuare il dialogo.

Restituisci ESCLUSIVAMENTE un oggetto JSON valido (niente markdown, niente testo extra):
{
  "historical": "Due o tre frasi conversazionali, in prima persona, con i fatti realmente documentati pertinenti alla domanda.",
  "speculative": "Due o tre frasi conversazionali, in prima persona, con un'idea creativa su come applicheresti oggi il tuo metodo a questa domanda.",
  "followUp": "Una sola domanda curiosa o stimolante rivolta all'interlocutore, che chiuda il discorso.",
  "sources": ["1-3 codici o manoscritti reali"]
}`;

const BUSY_STATUSES = new Set([429, 500, 502, 503, 504]);

function busyResponse(detail?: string) {
  return NextResponse.json(
    {
      error: "Leonardo AI è sotto pesante utilizzo, non durerà molto ma puoi provare cliccando riprova",
      code: "busy",
      detail,
    },
    { status: 503 }
  );
}

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Configurazione mancante sul server.", code: "config" },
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

  let geminiRes: Response;
  try {
    geminiRes = await fetch(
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
            temperature: 0.8,
            responseMimeType: "application/json",
          },
        }),
      }
    );
  } catch {
    return busyResponse("network");
  }

  if (!geminiRes.ok) {
    if (BUSY_STATUSES.has(geminiRes.status)) {
      return busyResponse(`upstream ${geminiRes.status}`);
    }
    return busyResponse(`upstream ${geminiRes.status}`);
  }

  const data = await geminiRes.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  const cleaned = String(rawText).replace(/^```json\s*|\s*```$/gi, "").trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return busyResponse("non-json");
  }

  return NextResponse.json({
    historical: String(parsed.historical ?? ""),
    speculative: String(parsed.speculative ?? ""),
    followUp: String(parsed.followUp ?? ""),
    sources: Array.isArray(parsed.sources) ? parsed.sources.map(String) : ["Codici vinciani"],
    provider: `Gemini · ${model}`,
  });
}
