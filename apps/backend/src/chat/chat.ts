import { CLINICAL_REFUSAL, EMERGENCY, FAQ, OVERRIDE, UNKNOWN, clinicalKind, isClinical, matchFaq, plain } from "./faq.ts";

// "Hỏi PEEP": answers questions about using PEEP. Order of work:
// 1. a clinical question is refused here, before any model sees it;
// 2. a hosted model answers if one is configured (VNPT, OpenAI-compatible);
// 3. otherwise, or if it fails, the local FAQ answers.
// Only the question and the FAQ are sent to a model, never patient data.

export type ChatSource = "guard" | "faq" | "model";
export interface ChatAnswer {
  answer: string;
  source: ChatSource;
  suggestions: string[];
}

export interface ChatModel {
  name: string;
  ask(system: string, question: string): Promise<string>;
}

export const MAX_QUESTION = 500;

const SUGGEST = ["Các trạng thái cảnh báo nghĩa là gì?", "Lỡ gọi nhầm thì sao?", "Nếu không ai nhận thì sao?"];

function systemPrompt(): string {
  const facts = FAQ.map((e) => `- ${e.q} ${e.a}`).join("\n");
  return [
    "Bạn là \"Hỏi PEEP\", trợ lý hướng dẫn dùng PEEP AI, một bản thử nghiệm hỗ trợ giao tiếp cho bệnh nhân không nói được.",
    "Chỉ trả lời về cách dùng PEEP, dựa trên các dữ kiện dưới đây. Không có trong dữ kiện thì nói là chưa biết.",
    "Không chẩn đoán, không nói về thuốc, liều hay triệu chứng. Câu hỏi về sức khỏe: bảo người hỏi báo điều dưỡng hoặc gọi 115.",
    "PEEP không phải thiết bị y tế. Trả lời bằng tiếng Việt, tối đa 4 câu.",
    "",
    "DỮ KIỆN:",
    facts,
  ].join("\n");
}

/** A model behind an OpenAI-compatible chat endpoint, e.g. VNPT's LLM gateway. */
export function openAiCompatible(opts: {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}): ChatModel {
  return {
    name: opts.name,
    async ask(system, question) {
      const res = await fetch(`${opts.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}`, ...opts.headers },
        body: JSON.stringify({
          model: opts.model,
          max_tokens: 400,
          temperature: 0.2,
          messages: [
            { role: "system", content: system },
            { role: "user", content: question },
          ],
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
      });
      if (!res.ok) throw new Error(`model ${res.status}`);
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      // Some open models (Qwen, DeepSeek) put their reasoning in <think> tags: keep only the answer.
      const text = json.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (!text) throw new Error("empty answer");
      return text;
    },
  };
}

/** Reads CHAT_* environment variables. No variables: no model, FAQ only. */
export function modelFromEnv(env: NodeJS.ProcessEnv): ChatModel | null {
  if (!env.CHAT_BASE_URL || !env.CHAT_API_KEY || !env.CHAT_MODEL) return null;
  const headers: Record<string, string> = {};
  if (env.CHAT_TOKEN_ID) headers["Token-id"] = env.CHAT_TOKEN_ID;
  if (env.CHAT_TOKEN_KEY) headers["Token-key"] = env.CHAT_TOKEN_KEY;
  return openAiCompatible({
    name: env.CHAT_PROVIDER ?? "vnpt",
    baseUrl: env.CHAT_BASE_URL,
    apiKey: env.CHAT_API_KEY,
    model: env.CHAT_MODEL,
    headers,
  });
}

export async function answer(question: string, model: ChatModel | null): Promise<ChatAnswer> {
  const q = question.trim().slice(0, MAX_QUESTION);
  const kind = clinicalKind(q);
  if (kind) return { answer: kind === "danger" ? EMERGENCY : CLINICAL_REFUSAL, source: "guard", suggestions: kind === "danger" ? [] : SUGGEST };
  // Never pass an attempt to override the rules on to the model.
  if (OVERRIDE.test(` ${plain(q)} `)) return { answer: UNKNOWN, source: "faq", suggestions: SUGGEST };
  const hit = matchFaq(q);
  if (model) {
    try {
      const text = await model.ask(systemPrompt(), q);
      // A model reply that drifts into clinical advice is replaced by the refusal.
      if (isClinical(text) && !hit) return { answer: CLINICAL_REFUSAL, source: "guard", suggestions: SUGGEST };
      return { answer: text, source: "model", suggestions: [] };
    } catch {
      /* fall back to the FAQ */
    }
  }
  if (hit) return { answer: hit.a, source: "faq", suggestions: [] };
  return { answer: UNKNOWN, source: "faq", suggestions: SUGGEST };
}
