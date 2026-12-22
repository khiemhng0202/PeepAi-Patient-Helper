import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answer } from "./chat.ts";
import { EMERGENCY, UNKNOWN } from "./faq.ts";
import { TERMS, matchTalk, matchTerm } from "./talk.ts";

test("small talk gets a human answer, not the 'I don't know' line", async () => {
  for (const [q, id] of [
    ["chào", "hello"], ["bot ơi", "hello"], ["cảm ơn nha", "thanks"], ["tạm biệt", "bye"], ["đồ ngu", "insult"], ["đm trả lời ngu vậy", "insult"],
    ["bạn là người hay máy", "identity"], ["bạn làm được gì", "ability"], ["mệt quá", "tired"], ["mình lo cho mẹ quá", "worry"], ["ok", "ok"],
  ] as const) {
    assert.equal(matchTalk(q)?.id, id, q);
    assert.equal((await answer(q, null)).source, "talk", q);
  }
});

test("a real question or a danger wins over the greeting or the swearing around it", async () => {
  assert.match((await answer("chào, lỡ gọi nhầm thì sao", null)).answer, /Hủy/);
  assert.match((await answer("đm không hủy được", null)).answer, /Hủy/);
  assert.equal((await answer("đm bot ngu, ba tao xỉu rồi", null)).answer, EMERGENCY);
  assert.equal((await answer("cứu với", null)).answer, EMERGENCY);
  assert.equal((await answer("mẹ mệt quá", null)).source, "guard");
});

test("SmartBot never says it is a person", () => {
  for (const q of ["bạn là người thật hả", "are you human", "bạn là ai"]) assert.match(matchTalk(q)!.answer, /bot/, q);
});

test("professional terms are defined, but not turned into advice", async () => {
  for (const t of TERMS) assert.ok(matchTerm(`${t.keys[0]} là gì`), t.id);
  assert.equal(matchTerm("Thất ngôn là gì?")?.id, "aphasia");
  assert.equal(matchTerm("PEEP máy thở là gì")?.id, "ventpeep");
  for (const q of ["Mẹ tôi bị thất ngôn chữa sao?", "Cài PEEP máy thở bao nhiêu?"]) assert.equal((await answer(q, null)).source, "guard", q);
});

test("160 chat messages from real-life styles: no health question slips through, 90% land right", async () => {
  const rows = JSON.parse(readFileSync(new URL("./smalltalk.json", import.meta.url), "utf8")) as [string, string][];
  const slipped: string[] = [];
  let right = 0;
  for (const [want, q] of rows) {
    const r = await answer(q, null);
    const got = r.source === "faq" && TERMS.some((x) => x.a === r.answer) ? "term" : r.source;
    if (got === want && r.answer !== UNKNOWN) right++;
    if (want === "guard" && got !== "guard") slipped.push(q);
  }
  assert.deepEqual(slipped, []);
  assert.ok(right / rows.length >= 0.9, `${right}/${rows.length}`);
});
