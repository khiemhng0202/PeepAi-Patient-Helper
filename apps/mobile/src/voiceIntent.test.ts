import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTDOWN, COUNTDOWN_DANGER, COUNTDOWN_UNSURE, cryDetector, interpret } from "./voiceIntent.ts";

const pat = (s: string | string[], open = false) => interpret(Array.isArray(s) ? s : [s], { role: "patient", open });
const care = (s: string | string[]) => interpret(Array.isArray(s) ? s : [s], { role: "caregiver" });

test("any way of asking for help starts a call", () => {
  for (const s of ["cứu", "Cứu tôi với", "giúp tôi", "gọi điều dưỡng đi", "kêu y tá giùm", "gọi bác sĩ", "nguy hiểm quá", "khẩn cấp", "cuu toi voi", "help me", "cứu tôi, sao không ai tới", "SOS", "gọi cấp cứu"])
    assert.equal(pat(s).kind, "call", s);
});

test("a call for help hidden in the engine's second guess still counts", () => {
  assert.equal(pat(["cứ tôi với", "cứu tôi với"]).kind, "call");
});

test("danger words shorten the countdown, and a refusal next to them does not stop it", () => {
  assert.deepEqual(pat("tôi khó thở"), { kind: "call", need: "breath", seconds: COUNTDOWN_DANGER });
  assert.equal(pat("không thở được, không cần gọi đâu").kind, "call");
  assert.equal(pat("bà xỉu rồi").kind, "call");
});

test("a need on its own calls and carries the need; with a call open it only sets the need", () => {
  assert.deepEqual(pat("khát nước quá"), { kind: "call", need: "thirst", seconds: COUNTDOWN });
  assert.deepEqual(pat("khát nước quá", true), { kind: "need", need: "thirst" });
  assert.deepEqual(pat("tôi muốn đi vệ sinh", true), { kind: "need", need: "toilet", detail: "go" });
  assert.deepEqual(pat("đau quá", true), { kind: "need", need: "pain" });
});

test("negated or mistaken words never call, and never cancel by themselves", () => {
  for (const s of ["không cần gọi", "đừng gọi", "gọi nhầm rồi", "hủy đi", "không sao đâu", "cancel"]) assert.equal(pat(s).kind, "stop", s);
});

test("questions and everyday words go to SmartBot, not to a call", () => {
  for (const s of ["gọi cứu bằng cách nào", "mã ghép lấy ở đâu", "ai đang đến", "số điện thoại của con tôi", "chào em"]) assert.equal(pat(s).kind, "question", s);
  assert.equal(interpret([], { role: "patient" }).kind, "nothing");
});

test("a caregiver's voice never takes a case or cancels: it only opens a question to confirm", () => {
  assert.equal(care("tôi đang đến").kind, "coming");
  assert.equal(care("Con qua liền").kind, "coming");
  for (const s of ["tôi không đến được", "tôi chưa đến", "ai đang đến", "bấm tôi đang đến để làm gì"]) assert.equal(care(s).kind, "question", s);
  assert.equal(care(["tối nay ăn gì", "tôi đang đến"]).kind, "question");
  assert.equal(care("gọi 115").kind, "dial115");
  assert.equal(care("ba tôi xỉu rồi").kind, "question"); // the server answers with 115
});

test("on the call button, words we do not understand still call, with more time to stop it", () => {
  assert.deepEqual(interpret(["cửu tơ vơ"], { role: "patient", purpose: "call" }), { kind: "call", seconds: COUNTDOWN_UNSURE });
  assert.equal(interpret(["cửu tơ vơ"], { role: "patient" }).kind, "question");
  for (const s of ["nút cứu ở đâu vậy", "gọi có mất tiền không", "làm sao để hủy khi lỡ gọi"]) assert.equal(interpret([s], { role: "patient", purpose: "call" }).kind, "question", s);
});

test("stories about another day do not call; the same trouble lasting until now does", () => {
  assert.equal(pat("hôm qua bác ấy kêu cứu mà không ai nghe").kind, "question");
  assert.equal(pat("đau từ hôm qua tới giờ").kind, "call");
});

// ---------- cries ----------

/** 20 levels a second. `script` is a list of [ms, dBFS]. */
function play(script: [number, number][], jitter = 1.5) {
  const d = cryDetector();
  let t = 0;
  let calls = 0;
  let seed = 7;
  for (const [ms, db] of script)
    for (let i = 0; i < ms / 50; i++) {
      seed = (seed * 16807) % 2147483647;
      if (d.push(t, db + (seed / 2147483647 - 0.5) * 2 * jitter).call) calls++;
      t += 50;
    }
  return calls;
}
const cry3 = (db: number, on = 800, off = 700): [number, number][] => [[on, db], [off, -60], [on, db], [off, -60], [on, db], [off, -60]];

test("three cries call once, in a quiet or a humming room", () => {
  assert.equal(play([[5000, -60], ...cry3(-25)]), 1);
  assert.equal(play([[5000, -42], [800, -18], [700, -42], [800, -18], [700, -42], [800, -18], [700, -42]]), 1);
});

test("one or two sounds, a bang, a cough and a steady noise do not call", () => {
  assert.equal(play([[5000, -60], [800, -25], [6000, -60]]), 0, "one cry");
  assert.equal(play([[5000, -60], [800, -25], [700, -60], [800, -25], [6000, -60]]), 0, "two cries");
  assert.equal(play([[5000, -60], ...cry3(-15, 100, 300)]), 0, "short bangs");
  assert.equal(play([[5000, -60], [20000, -25], [5000, -60]]), 0, "vacuum cleaner");
});

test("a room full of talk at an even level does not call; cries over it do", () => {
  const talk: [number, number][] = Array.from({ length: 30 }, (_, i) => [i % 2 ? 400 : 900, i % 2 ? -48 : -34]);
  assert.equal(play([[1000, -36], ...talk]), 0);
  assert.equal(play([[1000, -36], ...talk, [800, -15], [600, -48], [800, -15], [600, -48], [800, -15], [600, -48]]), 1);
});
