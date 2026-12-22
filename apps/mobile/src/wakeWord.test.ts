import { test } from "node:test";
import assert from "node:assert/strict";
import { enroll, heard, learn, phraseCutter, wakeListener, type Phrase } from "./wakeWord.ts";

// Made-up "words": a buzzing voice whose resonances glide between vowel positions.
const RATE = 16000;
type Word = [ms: number, f1: number, f2: number][];
const PEEP_OI: Word = [[160, 300, 2300], [60, 300, 1500], [140, 550, 1000], [160, 350, 2100]];
const OTHER: Word = [[150, 750, 1200], [120, 400, 800], [250, 700, 1700]];

function sound(parts: (Word | number)[], { pitch = 130, speed = 1, noise = 0.001 } = {}): Float32Array {
  const out: number[] = [];
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const p of parts) {
    if (typeof p === "number") {
      for (let i = 0; i < (p * RATE) / 1000; i++) out.push(rnd() * noise);
      continue;
    }
    for (const [i0, [ms, a1, a2]] of p.entries()) {
      const next = p[i0 + 1] ?? p[i0]!;
      const n = Math.round((ms / speed) * (RATE / 1000));
      for (let i = 0; i < n; i++) {
        const t = out.length / RATE;
        const f1 = a1 + ((next[1] - a1) * i) / n;
        const f2 = a2 + ((next[2] - a2) * i) / n;
        let v = 0;
        for (let h = 1; h * pitch < 3800; h++) v += Math.sin(2 * Math.PI * h * pitch * t) * (Math.exp(-(((h * pitch - f1) / 120) ** 2)) + 0.6 * Math.exp(-(((h * pitch - f2) / 180) ** 2)));
        out.push(v * 0.12 + rnd() * noise);
      }
    }
  }
  return Float32Array.from(out);
}
function phrases(x: Float32Array): Phrase[] {
  const out: Phrase[] = [];
  const c = phraseCutter(RATE, (p) => out.push(p));
  for (let i = 0; i < x.length; i += 2048) c.push(x.subarray(i, i + 2048));
  return out;
}
const one = (w: Word, o = {}) => phrases(sound([600, w, 600], o))[0]!;
const whole = (p: Phrase) => p.cut(p.frames);
const model = learn([one(PEEP_OI), one(PEEP_OI, { speed: 0.9 }), one(PEEP_OI, { speed: 1.1, pitch: 138 })].map(whole))!;

test("learns from three takes and refuses three different words", () => {
  assert.ok(model);
  assert.equal(learn([one(PEEP_OI), one(OTHER), one(PEEP_OI)].map(whole)), null);
  assert.equal(learn([whole(one(PEEP_OI))]), null);
});

test("hears the phrase again: faster, slower, higher, and with some noise", () => {
  for (const o of [{}, { speed: 0.85 }, { speed: 1.2 }, { pitch: 145 }, { noise: 0.004 }]) assert.equal(heard([model], one(PEEP_OI, o)), "yes", JSON.stringify(o));
});

test("ignores another word, silence and long talk", () => {
  assert.equal(heard([model], one(OTHER)), "no");
  assert.equal(phrases(sound([4000])).length, 0);
  for (const p of phrases(sound([600, ...Array.from({ length: 12 }, () => OTHER), 600]))) assert.equal(heard([model], p), "no");
});

test("words said in the same breath are reported as more", () => {
  assert.equal(heard([model], phrases(sound([600, [...PEEP_OI, ...OTHER], 600]))[0]!), "more");
});

test("nobody recorded, nobody recognised", () => assert.equal(heard([], one(PEEP_OI)), "no"));

test('a pause between "PEEP" and "ơi" is still one phrase, and still heard', () => {
  const [first, ...rest] = PEEP_OI;
  // "PEEP" keeps its closing sound; only silence is added after it.
  const split = phrases(sound([600, [first!, [30, 300, 1900]], 250, rest, 700]));
  assert.equal(split.length, 1);
  assert.equal(heard([model], split[0]!), "yes");
});

test("one bad take costs one more take, not a restart", () => {
  const good = [one(PEEP_OI), one(PEEP_OI, { speed: 0.9 }), one(PEEP_OI, { speed: 1.1 })];
  assert.equal(enroll([good[0]!, one(OTHER), good[1]!]), null);
  assert.equal(enroll([good[0]!, one(OTHER), good[1]!, good[2]!])?.used, 4);
});

test("a near miss counts only when repeated soon after", () => {
  const p = one(PEEP_OI, { speed: 0.85, pitch: 150 });
  // Find a model for which this take is just outside the limit.
  const tight = Array.from({ length: 200 }, (_, i) => ({ ...model, limit: 2.2 - i * 0.01 })).find((m) => heard([m], p) === "no")!;
  assert.ok(tight);
  const soon = wakeListener([tight]);
  assert.deepEqual([soon(p, 0), soon(p, 3000)], ["no", "yes"]);
  const late = wakeListener([tight]);
  assert.deepEqual([late(p, 0), late(p, 20000)], ["no", "no"]);
});
