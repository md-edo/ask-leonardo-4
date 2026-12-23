"use client";

import { FormEvent, KeyboardEvent, useEffect, useState } from "react";

type Tab = "chat" | "sketchbook" | "inventions";
type Message = { role: "user" | "assistant"; content: string };
type ReplyData = {
  historical: string;
  speculative: string;
  followUp?: string;
  sources: string[];
  provider?: string;
};
type Entry =
  | { kind: "user"; text: string }
  | { kind: "reply"; data: ReplyData }
  | { kind: "error"; message: string; retryText: string };

const STORAGE_KEY = "leonardo-chat-v1";
const BUSY_MESSAGE = "Leonardo AI è sotto pesante utilizzo, non durerà molto ma puoi provare cliccando riprova";

const QUICK_PROMPTS = [
  { label: "Progetta un'invenzione", q: "Come avresti progettato un robot oggi?" },
  { label: "Spiega un concetto", q: "Come utilizzeresti l'intelligenza artificiale per studiare il corpo umano?" },
  { label: "Schizza un'idea", q: "Quale soluzione proporresti per ridurre l'inquinamento?" },
  { label: "Aiutami a studiare", q: "Cosa pensi dell'intelligenza artificiale generativa?" },
];

export default function HomePage() {
  const [tab, setTab] = useState<Tab>("chat");
  const [messages, setMessages] = useState<Message[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const hasChat = entries.length > 0;
  const canSend = input.trim().length > 0 && !loading;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { messages?: Message[]; entries?: Entry[] };
        if (Array.isArray(saved.messages)) setMessages(saved.messages);
        if (Array.isArray(saved.entries)) setEntries(saved.entries);
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (entries.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ messages, entries }));
    }
  }, [messages, entries, hydrated]);

  async function send(raw: string, opts?: { retry?: boolean }) {
    const clean = raw.trim();
    if (!clean) {
      setError("Scrivi una domanda prima di inviare.");
      return;
    }
    setTab("chat");
    setError("");

    // A retry reuses the last user message already on screen, so it is not added again.
    const base = opts?.retry ? messages : [...messages, { role: "user" as const, content: clean }];
    setMessages(base);
    if (!opts?.retry) {
      setEntries((prev) => [...prev, { kind: "user", text: clean }]);
    }
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: base }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.code === "busy" ? BUSY_MESSAGE : data.error || `HTTP ${res.status}`);

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: [data.historical, data.speculative, data.followUp].filter(Boolean).join("\n") },
      ]);
      setEntries((prev) => {
        // Drop the busy card from the failed attempt before adding the real reply.
        const withoutBusy = prev.filter((e) => !(e.kind === "error" && e.retryText === clean));
        return [...withoutBusy, { kind: "reply", data }];
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : BUSY_MESSAGE;
      setEntries((prev) => {
        const withoutBusy = opts?.retry ? prev.filter((e) => !(e.kind === "error" && e.retryText === clean)) : prev;
        return [...withoutBusy, { kind: "error", message: msg, retryText: clean }];
      });
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }

  function resetSession() {
    setMessages([]);
    setEntries([]);
    setError("");
    setTab("chat");
    window.localStorage.removeItem(STORAGE_KEY);
  }

  // The last user message is the one to resend when Riprova is pressed.
  function retryLast(text: string) {
    void send(text, { retry: true });
  }

  return (
    <div className="shell">
      <header className="topbar">
        <button type="button" className="brand" onClick={resetSession}>
          <span className="brand-seal" aria-hidden="true">
            <svg width="42" height="42" viewBox="0 0 48 48" fill="none">
              <circle cx="24" cy="24" r="20" stroke="#c6a66c" strokeWidth="1" strokeOpacity="0.8" />
              <rect x="7" y="7" width="34" height="34" stroke="#c6a66c" strokeWidth="0.7" strokeOpacity="0.45" />
              <circle cx="24" cy="14" r="2.6" stroke="#b38f52" strokeWidth="1" />
              <path
                d="M24 17v13M10 19h28M13 11l11 9 11-9M24 30l-7 11M24 30l7 11M18 30l-4 10M30 30l4 10"
                stroke="#b38f52"
                strokeWidth="0.95"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="brand-word">Leonardo</span>
        </button>

        <nav className="nav-tabs" aria-label="Navigazione principale">
          <button type="button" className={`nav-tab ${tab === "chat" ? "active" : ""}`} onClick={() => setTab("chat")}>
            Chat
          </button>
          <button type="button" className={`nav-tab ${tab === "sketchbook" ? "active" : ""}`} onClick={() => setTab("sketchbook")}>
            Taccuino
          </button>
          <button type="button" className={`nav-tab ${tab === "inventions" ? "active" : ""}`} onClick={() => setTab("inventions")}>
            Invenzioni
          </button>
        </nav>

        <div className="nav-right">
          <button type="button" className="new-chat-btn" onClick={resetSession}>
            <span>+</span>
            <span>Nuova chat</span>
          </button>
          {!imgFailed ? (
            <img src="/leonardo.png" alt="Leonardo" className="nav-avatar" onError={() => setImgFailed(true)} />
          ) : (
            <span className="nav-avatar-fallback" aria-hidden="true">L</span>
          )}
        </div>
      </header>

      <main className={`main ${tab === "chat" && hasChat ? "chat-mode" : ""}`}>
        {tab === "sketchbook" && (
          <section className="info-panel">
            <h2>Taccuino</h2>
            <p>
              Appunti, schizzi e studi anatomici tratti dai codici vinciani — in arrivo nella prossima versione di Ask Leonardo 4.0.
            </p>
          </section>
        )}

        {tab === "inventions" && (
          <section className="info-panel">
            <h2>Invenzioni</h2>
            <p>
              Dal Codice Atlantico alla robotica contemporanea: esplora i principi meccanici di Leonardo applicati al presente.
            </p>
          </section>
        )}

        {tab === "chat" && !hasChat && (
          <section className="hero-wrap">
            <h1 className="hero-title">Ciao, sono Leonardo.</h1>

            <div className="portrait-stage" aria-hidden="true">
              <svg className="vitruvian-svg" viewBox="0 0 340 330" fill="none">
                <circle cx="170" cy="165" r="142" stroke="#c6a66c" strokeWidth="1.2" strokeOpacity="0.82" />
                <rect x="44" y="38" width="252" height="254" stroke="#c6a66c" strokeWidth="0.85" strokeOpacity="0.48" />
                <line x1="170" y1="6" x2="170" y2="322" stroke="#c6a66c" strokeWidth="0.6" strokeOpacity="0.28" />
                <line x1="14" y1="165" x2="326" y2="165" stroke="#c6a66c" strokeWidth="0.6" strokeOpacity="0.28" />
                <line x1="28" y1="38" x2="312" y2="38" stroke="#c6a66c" strokeWidth="0.5" strokeOpacity="0.22" />
                <line x1="28" y1="292" x2="312" y2="292" stroke="#c6a66c" strokeWidth="0.5" strokeOpacity="0.22" />
                <line x1="212" y1="38" x2="212" y2="292" stroke="#c6a66c" strokeWidth="0.55" strokeOpacity="0.32" />
                <line x1="212" y1="194" x2="296" y2="194" stroke="#c6a66c" strokeWidth="0.55" strokeOpacity="0.32" />
                <path d="M212 194 A 84 84 0 0 1 296 110 M296 110 A 84 84 0 0 1 212 292" stroke="#c6a66c" strokeWidth="0.7" strokeOpacity="0.42" />
                <circle cx="242" cy="176" r="18" stroke="#c6a66c" strokeWidth="0.6" strokeOpacity="0.38" />
              </svg>
              {!imgFailed ? (
                <img src="/leonardo.png" alt="Leonardo da Vinci" className="portrait-img" onError={() => setImgFailed(true)} />
              ) : (
                <div className="portrait-fallback">L</div>
              )}
            </div>

            <p className="tagline">Inventa. Schizza. Componi.</p>

            <form className="composer" onSubmit={onSubmit} noValidate>
              <div className="pill-box">
                <textarea
                  rows={1}
                  value={input}
                  placeholder="Chiedi qualsiasi cosa"
                  onChange={(e) => {
                    setInput(e.target.value);
                    if (error) setError("");
                  }}
                  onKeyDown={onKeyDown}
                />
                <button type="submit" className={`send-btn ${canSend ? "" : "send-empty"}`} disabled={!canSend} aria-label="Invia">
                  ↑
                </button>
              </div>
              <div className="composer-error" aria-live="polite">
                {error}
              </div>
            </form>

            <div className="quick-links">
              {QUICK_PROMPTS.map((item, i) => (
                <span key={item.label} className="quick-item">
                  {i > 0 && <span className="quick-dot" aria-hidden="true" />}
                  <button type="button" className="quick-link" onClick={() => void send(item.q)}>
                    {item.label}
                  </button>
                </span>
              ))}
            </div>
          </section>
        )}

        {tab === "chat" && hasChat && (
          <>
            <div className="feed">
              {entries.map((entry, idx) => {
                if (entry.kind === "user") {
                  return (
                    <div key={idx} className="msg-user">
                      {entry.text}
                    </div>
                  );
                }
                if (entry.kind === "error") {
                  return (
                    <div key={idx} className="msg-card busy-card">
                      <p className="busy-text">{entry.message}</p>
                      <button
                        type="button"
                        className="retry-btn"
                        disabled={loading}
                        onClick={() => retryLast(entry.retryText)}
                      >
                        Riprova
                      </button>
                    </div>
                  );
                }
                return (
                  <article key={idx} className="msg-card">
                    <div className="layer layer-hist">
                      <div className="layer-tag">Storicamente documentato</div>
                      <p>{entry.data.historical}</p>
                    </div>
                    <div className="layer layer-spec">
                      <div className="layer-tag">Ipotesi creativa</div>
                      <p>{entry.data.speculative}</p>
                    </div>
                    {entry.data.followUp && <p className="follow-up">{entry.data.followUp}</p>}
                    <div className="meta">
                      <span>Fonti: {(entry.data.sources || []).join(" · ") || "Codici vinciani"}</span>
                    </div>
                  </article>
                );
              })}

              {loading && (
                <div className="msg-card">
                  <span className="meta">Elaborazione in corso…</span>
                </div>
              )}
            </div>

            <form className="composer sticky" onSubmit={onSubmit} noValidate>
              <div className="pill-box">
                <textarea
                  rows={1}
                  value={input}
                  placeholder="Chiedi qualsiasi cosa"
                  onChange={(e) => {
                    setInput(e.target.value);
                    if (error) setError("");
                  }}
                  onKeyDown={onKeyDown}
                />
                <button type="submit" className={`send-btn ${canSend ? "" : "send-empty"}`} disabled={!canSend} aria-label="Invia">
                  ↑
                </button>
              </div>
              <div className="composer-error" aria-live="polite">
                {error}
              </div>
            </form>
          </>
        )}
      </main>

      <footer className="footer">
        <span>Leonardo AI — Intelligenza rinascimentale</span>
        <span>Firenze · 1508 → Oggi</span>
      </footer>
    </div>
  );
}
