import { useRef, useState, type FormEvent } from "react";
import { askPeep, type ChatReply } from "./api.ts";
import { Button, Chip, ErrorNote } from "./ui.tsx";

// "Hỏi PEEP": questions about using PEEP. The server refuses health questions
// before any model sees them, and answers from a fixed FAQ when no model is set.

interface Turn {
  q: string;
  a?: ChatReply;
  failed?: boolean;
}

const STARTERS = ["Các trạng thái cảnh báo nghĩa là gì?", "Nếu không ai nhận thì sao?", "Bản bàn giao ca lấy từ đâu?"];
const SOURCE: Record<ChatReply["source"], string> = { faq: "Theo hướng dẫn PEEP", model: "AI trả lời, dựa trên hướng dẫn PEEP", guard: "Ngoài phạm vi" };

export function AskPeep({ token }: { token: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setText("");
    setBusy(true);
    setTurns((t) => [...t, { q: question }]);
    try {
      const a = await askPeep(token, question);
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)));
    } catch {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, failed: true } : x)));
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void ask(text);
  }

  const last = turns.at(-1);
  const suggestions = last?.a?.suggestions.length ? last.a.suggestions : turns.length ? [] : STARTERS;

  return (
    <section id="ask" className="mt-7 scroll-mt-6" aria-labelledby="ask-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="ask-title" className="text-xl font-semibold">Hỏi PEEP</h2>
        <p className="text-sm text-mutedfg">Hỏi về cách dùng PEEP. Không tư vấn sức khỏe.</p>
      </div>
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        {turns.length > 0 && (
          <ol className="mb-4 flex flex-col gap-4" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} className="flex flex-col gap-2">
                <p className="self-end rounded-xl bg-accentsoft px-4 py-2 text-accent">{t.q}</p>
                {t.a ? (
                  <div className={`max-w-prose rounded-xl border px-4 py-3 ${t.a.source === "guard" ? "border-warn/40 bg-warnsoft" : "border-border bg-bg"}`}>
                    <p>{t.a.answer}</p>
                    <p className="mt-2"><Chip tone={t.a.source === "guard" ? "warn" : "neutral"}>{SOURCE[t.a.source]}</Chip></p>
                  </div>
                ) : t.failed ? (
                  <ErrorNote>Chưa gửi được câu hỏi. Kiểm tra kết nối rồi hỏi lại.</ErrorNote>
                ) : (
                  <p className="text-mutedfg" role="status">Đang trả lời…</p>
                )}
              </li>
            ))}
          </ol>
        )}
        {suggestions.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} type="button" disabled={busy} onClick={() => void ask(s)} className="focus-ring min-h-12 rounded-full border border-control bg-card px-4 text-left hover:bg-raised">
                {s}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={submit} className="relative flex flex-wrap gap-2">
          <label htmlFor="ask-input" className="sr-only">Câu hỏi cho PEEP</label>
          <input
            id="ask-input"
            ref={input}
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ví dụ: lỡ gọi nhầm thì sao?"
            className="focus-ring min-h-12 min-w-0 flex-1 basis-56 rounded-lg border border-control bg-card px-4"
          />
          <Button type="submit" variant="primary" busy={busy} disabled={!text.trim()}>Hỏi</Button>
        </form>
        <p className="mt-2 text-sm text-mutedfg">Câu hỏi về bệnh, thuốc hay triệu chứng sẽ không được trả lời: hãy báo điều dưỡng hoặc gọi 115.</p>
      </div>
    </section>
  );
}
