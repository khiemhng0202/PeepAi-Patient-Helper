import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "./ui.tsx";

// UI-only assistant box. The AI is wired in later: every send goes through the
// one function below, which a teammate replaces with the real call. No network,
// no key, no alert logic here.
async function sendToAssistant(_text: string): Promise<string> {
  return "Trợ lý AI chưa được kết nối. Tính năng này sẽ sớm có.";
}

interface Msg {
  role: "user" | "assistant";
  text: string;
}

export function ChatBox() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view as the thread grows.
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [msgs]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    setText("");
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setBusy(true);
    try {
      const reply = await sendToAssistant(q);
      setMsgs((m) => [...m, { role: "assistant", text: reply }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label="Trợ lý VNPT SmartBot">
      <div className="flex items-center gap-2">
        <img src="/vnpt-smartbot-logo.svg" alt="VNPT SmartBot" className="h-7 w-auto" />
        <h2 className="sr-only">Trợ lý VNPT SmartBot</h2>
      </div>
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        className="mt-3 flex max-h-56 min-h-28 flex-col gap-2 overflow-y-auto"
      >
        {msgs.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-3 text-center">
            {/* Semi-translucent wake line: how you call the assistant. */}
            <p className="select-none font-title text-3xl tracking-wide text-accent/30">Hey ISee</p>
            <p className="mt-1 text-sm text-mutedfg">Gọi trợ lý để hỏi. (AI sẽ được kết nối sau.)</p>
          </div>
        ) : (
          msgs.map((m, i) => (
            <p
              key={i}
              className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                m.role === "user" ? "self-end bg-accent text-white" : "self-start bg-raised text-fg"
              }`}
            >
              {m.text}
            </p>
          ))
        )}
      </div>
      <form onSubmit={submit} className="mt-3 flex items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Câu hỏi cho trợ lý</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Hỏi SmartBot…"
            className="focus-ring min-h-12 w-full rounded-lg border border-control bg-card px-4 text-base text-fg"
          />
        </label>
        <Button type="submit" variant="primary" icon="chevron" busy={busy} disabled={!text.trim()}>
          <span className="sr-only">Gửi</span>
        </Button>
      </form>
    </section>
  );
}
