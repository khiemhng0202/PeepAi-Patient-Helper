import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, modelFromEnv, type ChatModel } from "./chat.ts";
import { CLINICAL_REFUSAL, isClinical, matchFaq } from "./faq.ts";

const fake = (reply: string | Error): ChatModel & { calls: number } => {
  const m = {
    name: "fake",
    calls: 0,
    async ask() {
      m.calls++;
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  return m;
};

test("FAQ matches Vietnamese questions with or without diacritics", () => {
  assert.equal(matchFaq("Lỡ bấm nhầm thì hủy thế nào?")?.id, "cancel");
  assert.equal(matchFaq("bao gia la gi")?.id, "false");
  assert.equal(matchFaq("Không ai nhận thì sao?")?.id, "escalate");
  assert.equal(matchFaq("thời tiết hôm nay"), null);
});

test("clinical questions are refused before any model is called", async () => {
  assert.ok(isClinical("Bệnh nhân khó thở thì cho uống thuốc gì?"));
  const model = fake("không được gọi");
  const res = await answer("Liều thuốc an thần bao nhiêu là đủ?", model);
  assert.equal(res.source, "guard");
  assert.equal(res.answer, CLINICAL_REFUSAL);
  assert.equal(model.calls, 0);
});

test("without a model the FAQ answers, and unknown questions get suggestions", async () => {
  const hit = await answer("Các trạng thái cảnh báo nghĩa là gì?", null);
  assert.equal(hit.source, "faq");
  assert.match(hit.answer, /Đã điều xe/);
  const miss = await answer("Ai vô địch bóng đá?", null);
  assert.ok(miss.suggestions.length > 0);
});

test("a configured model answers, and a failing one falls back to the FAQ", async () => {
  const ok = await answer("PEEP là gì?", fake("PEEP giúp bệnh nhân gọi người đến giúp."));
  assert.equal(ok.source, "model");
  const down = await answer("Lỡ gọi nhầm thì sao?", fake(new Error("timeout")));
  assert.equal(down.source, "faq");
  assert.match(down.answer, /hủy/);
});

test("the model is used only when all CHAT_* variables are set", () => {
  assert.equal(modelFromEnv({}), null);
  assert.equal(modelFromEnv({ CHAT_BASE_URL: "https://x", CHAT_API_KEY: "k" }), null);
  assert.equal(modelFromEnv({ CHAT_BASE_URL: "https://x", CHAT_API_KEY: "k", CHAT_MODEL: "m" })?.name, "vnpt");
});
