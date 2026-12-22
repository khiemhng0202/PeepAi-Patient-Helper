import { useEffect, useRef, useState, type FormEvent } from "react";
import { askPeep, type ChatReply } from "./api.ts";
import { speak } from "./sound.tsx";
import { Button, Chip, ErrorNote, Icon } from "./ui.tsx";
import { PROBLEM, canListen, listenOnce, type VoiceProblem } from "./voice.ts";

// SmartBot box. Questions go to the backend's /chat, which refuses health
// questions before any model sees them and falls back to a fixed guide when no
// model is set. Questions about who is calling are answered here, from the board,
// so patient data never leaves the page.

interface Turn {
  q: string;
  a?: Omit<ChatReply, "source"> & { source: ChatReply["source"] | "board" };
  failed?: boolean;
}

const STARTERS = ["Ai đang cần giúp?", "Nếu không ai nhận thì sao?", "Bản bàn giao ca lấy từ đâu?"];
/** Small talk carries no source label. */
const SOURCE: Partial<Record<ChatReply["source"] | "board", string>> = {
  board: "Từ bảng điều phối",
  faq: "Theo hướng dẫn PEEP",
  model: "AI trả lời, dựa trên hướng dẫn PEEP",
  guard: "Ngoài phạm vi",
};

export interface Ask {
  turns: Turn[];
  busy: boolean;
  /** `aloud`: the question was spoken, so the answer is read out too. */
  ask: (q: string, aloud?: boolean) => Promise<void>;
}

/** The thread lives in the board, so it survives opening and closing a patient. */
export function useAsk(token: string, whoNeeds: () => string): Ask {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  async function ask(raw: string, aloud = false) {
    const q = raw.trim();
    if (!q || busy) return;
    if (/\bai\b.*(cần giúp|đang gọi|gọi cứu|chờ lâu)/i.test(q.normalize("NFC"))) {
      const answer = whoNeeds();
      setTurns((t) => [...t.slice(-19), { q, a: { answer, source: "board", suggestions: [] } }]);
      if (aloud) speak(answer);
      return;
    }
    setBusy(true);
    setTurns((t) => [...t.slice(-19), { q }]);
    const settle = (patch: Partial<Turn>) => setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, ...patch } : x)));
    try {
      const a = await askPeep(token, q);
      settle({ a });
      if (aloud) speak(a.answer);
    } catch {
      settle({ failed: true });
    } finally {
      setBusy(false);
    }
  }

  return { turns, busy, ask };
}

export function ChatBox({ id, chat }: { id: string; chat: Ask }) {
  const { turns, busy, ask } = chat;
  const [text, setText] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const [mic, setMic] = useState<{ on: boolean; note: string | null }>({ on: false, note: null });
  const session = useRef<{ stop: () => void } | null>(null);
  useEffect(() => () => session.current?.stop(), []);

  async function talk() {
    if (mic.on) return session.current?.stop();
    setMic({ on: true, note: null });
    const s = listenOnce((note) => setMic({ on: true, note }));
    session.current = s;
    try {
      const heard = await s.done;
      setMic({ on: false, note: null });
      if (heard) void ask(heard, true);
    } catch (e) {
      setMic({ on: false, note: PROBLEM[e as VoiceProblem] });
    }
  }

  // Keep the newest message in view as the thread grows.
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [turns]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    void ask(text);
    setText("");
  }

  const last = turns.at(-1);
  const chips = turns.length === 0 ? STARTERS : last?.a?.suggestions ?? [];

  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-border bg-card p-4" aria-label="Trợ lý VNPT SmartBot">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <img src="/vnpt-smartbot-logo.svg" alt="VNPT SmartBot" className="h-7 w-auto" />
        <h2 className="sr-only">Trợ lý VNPT SmartBot</h2>
        <p className="text-sm text-mutedfg">Hỏi về cách dùng PEEP</p>
      </div>
      {turns.length > 0 && (
        <div ref={logRef} role="log" aria-live="polite" tabIndex={0} aria-label="Hội thoại với trợ lý" className="focus-ring mt-3 flex max-h-80 flex-col gap-3 overflow-y-auto rounded-lg">
          {turns.map((t, i) => (
            <div key={i} className="flex flex-col gap-2">
              <p className="max-w-[85%] self-end rounded-lg bg-accent px-3 py-2 text-white">{t.q}</p>
              {t.a ? (
                <div className={`max-w-[92%] self-start rounded-lg border px-3 py-2 ${t.a.source === "guard" ? "border-warn/40 bg-warnsoft" : "border-border bg-raised"}`}>
                  <p className="whitespace-pre-line">{t.a.answer}</p>
                  {SOURCE[t.a.source] && <p className="mt-2"><Chip tone={t.a.source === "guard" ? "warn" : "neutral"}>{SOURCE[t.a.source]}</Chip></p>}
                </div>
              ) : t.failed ? (
                <ErrorNote>Chưa gửi được câu hỏi. Kiểm tra kết nối rồi hỏi lại.</ErrorNote>
              ) : (
                <p className="text-mutedfg">Đang trả lời…</p>
              )}
            </div>
          ))}
        </div>
      )}
      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {chips.map((s) => (
            <button key={s} type="button" disabled={busy} onClick={() => void ask(s)} className="focus-ring min-h-12 rounded-full border border-control bg-card px-4 text-left hover:bg-raised">
              {s}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="relative mt-3 flex items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Câu hỏi cho trợ lý</span>
          <input
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            placeholder="Hỏi SmartBot…"
            className="focus-ring min-h-12 w-full rounded-lg border border-control bg-card px-4 text-base text-fg"
          />
        </label>
        {canListen && (
          <button
            type="button"
            onClick={() => void talk()}
            disabled={busy}
            aria-pressed={mic.on}
            aria-label={mic.on ? "Dừng nghe" : "Hỏi bằng giọng nói"}
            className={`focus-ring grid min-h-12 min-w-12 place-items-center rounded-lg border ${mic.on ? "border-danger bg-danger text-white" : "border-control bg-card hover:bg-raised"}`}
          >
            <Icon name="mic" />
          </button>
        )}
        <Button type="submit" variant="primary" busy={busy} disabled={!text.trim()}>Hỏi</Button>
      </form>
      {(mic.on || mic.note) && (
        <p role="status" className="mt-2">{mic.note ?? "Đang nghe… Lời nói có thể được gửi tới dịch vụ nhận giọng của trình duyệt. Đừng nói tên hay bệnh của người bệnh."}</p>
      )}
      <p className="mt-2 text-sm text-mutedfg">Không tư vấn sức khỏe. Khẩn cấp: báo điều dưỡng hoặc gọi 115.</p>
    </section>
  );
}
