import { test } from "node:test";
import assert from "node:assert/strict";
import { NEED_DETAILS, NEED_IDS } from "../../../packages/types/src/index.ts";
import type { Alert } from "@peep/types";
import { strings } from "./i18n.ts";
import { clockText, named, statusText, summaryText, waitingNews } from "./voiceAnswers.ts";
import { detailsOf, interpret, readDetail, topicOf, yesNo } from "./voiceIntent.ts";

const t = strings.vi;
const NOW = new Date(2026, 11, 23, 14, 5).getTime();
const MIN = 60_000;
const call = (o: Partial<Alert> = {}): Alert => ({ id: "x", patientId: "p1", status: "delivered", repeatCount: 0, createdAt: NOW - 40_000, provisionalUntil: 0, notified: ["family_caregiver"], ...o });
const caregiver = { name: "Lan", role: "family_caregiver" as const, at: NOW - MIN };

test("the phone knows which questions it can answer itself", () => {
  for (const s of ["có ai tới chưa", "ai đang tới vậy", "tới chưa", "sao lâu quá vậy", "đợi bao lâu rồi", "bệnh viện biết chưa", "gửi chưa", "đã gọi cho con tôi chưa", "peep ơi có ai nhận chưa"]) assert.equal(topicOf(s, "patient"), "status", s);
  for (const s of ["hôm nay bà A gọi mấy lần", "tóm tắt giúp tôi", "hôm nay thế nào", "lần cuối bà gọi lúc nào", "hôm nay có mấy cuộc gọi", "bà A hay cần gì"]) assert.equal(topicOf(s, "caregiver"), "summary", s);
  for (const s of ["mấy giờ rồi", "hôm nay thứ mấy", "bây giờ là mấy giờ rồi em"]) assert.equal(topicOf(s, "patient"), "clock", s);
  for (const s of ["thôi", "cảm ơn nha", "hết rồi", "dạ cảm ơn", "không cần nữa", "tạm biệt"]) assert.equal(topicOf(s, "patient"), "bye", s);
  for (const s of ["tôi chưa uống nước", "kể chuyện đi", "đau quá", "không thở được", "thôi chết rồi", "không ổn rồi"]) assert.equal(topicOf(s, "patient"), null, s);
  for (const s of ["bệnh tình hôm nay thế nào", "hôm nay uống thuốc mấy lần", "mấy giờ uống thuốc"]) assert.equal(topicOf(s, "caregiver"), null, s);
});

test("asking about the call never starts another one, a plea still does", () => {
  const who = { role: "patient", purpose: "call" } as const;
  for (const open of [true, false]) for (const s of ["có ai tới chưa", "đã gọi cứu chưa", "sao lâu quá vậy"]) assert.equal(interpret([s], { ...who, open }).kind, "question", s);
  assert.equal(interpret(["cứu tôi sao lâu quá vậy"], who).kind, "call");
  assert.equal(interpret(["không thở được có ai tới chưa"], who).kind, "call");
  assert.equal(interpret(["gọi lại"], { ...who, open: true }).kind, "call");
});

test('"PEEP ơi" with words we do not know asks first; the call button still calls', () => {
  assert.deepEqual(interpret(["kể chuyện đi"], { role: "patient", purpose: "wake" }), { kind: "question", text: "kể chuyện đi", unsure: true });
  assert.equal(interpret(["ú ớ a"], { role: "patient", purpose: "call" }).kind, "call");
  assert.equal(interpret(["cứu tôi"], { role: "patient", purpose: "wake" }).kind, "call");
});

test("yes, no, and everything unclear", () => {
  for (const s of ["có", "ừ", "dạ có", "ờ", "đúng rồi", "gọi đi", "có gọi giúp tôi"]) assert.equal(yesNo([s]), "yes", s);
  for (const s of ["không", "dạ không", "không cần đâu", "thôi", "đừng gọi", "không sao"]) assert.equal(yesNo([s]), "no", s);
  for (const s of ["không thở được", "không ổn", "a a", "hôm nay trời đẹp", "không biết"]) assert.equal(yesNo([s]), null, s);
});

test("the phone offers exactly the details the server accepts", () => {
  for (const n of NEED_IDS) assert.deepEqual([...detailsOf(n)].sort(), [...(NEED_DETAILS[n] ?? [])].sort(), n);
});

test("where it hurts, and what else the need can say", () => {
  const c: [Parameters<typeof readDetail>[0], string, string | undefined][] = [
    ["pain", "đau đầu quá", "head"], ["pain", "ở bụng", "belly"], ["pain", "đau ở đâu", undefined], ["pain", "đau cổ họng", "throat"], ["pain", "chân", "limb"], ["pain", "đau quá", undefined],
    ["temperature", "lạnh lắm", "cold"], ["toilet", "thay tã", "change"], ["toilet", "mắc tiểu", "go"], ["position", "bên phải", "right"], ["position", "không phải", undefined], ["thirst", "nóng", undefined],
  ];
  for (const [need, s, want] of c) assert.equal(readDetail(need, s), want, s);
  assert.deepEqual(interpret(["đau bụng quá"], { role: "patient" }), { kind: "call", need: "pain", detail: "belly", seconds: 5 });
});

test("the call status never promises anyone who has not answered", () => {
  assert.equal(statusText({ alert: null, answeredBy: null }, NOW, t), t.st_none);
  assert.equal(statusText({ alert: call({ status: "resolved" }), answeredBy: null }, NOW, t), t.st_none);
  const waiting = statusText({ alert: call({ escalatesAt: NOW + 20_000 }), answeredBy: null }, NOW, t);
  assert.match(waiting, /cách đây 40 giây.*Chưa có ai trả lời.*20 giây nữa/);
  assert.doesNotMatch(waiting, /đang đến/);
  assert.match(statusText({ alert: call({ status: "acknowledged" }), answeredBy: caregiver }, NOW, t), /Lan đã nhận.*không biết chính xác/);
});

test("news while waiting comes in steps, not all the time", () => {
  const at = (s: number, o: Partial<Alert> = {}) => waitingNews({ alert: call({ createdAt: NOW - s * 1000, ...o }), answeredBy: null }, NOW, t);
  assert.equal(at(20), null);
  assert.equal(at(35)!.key, at(55)!.key);
  assert.notEqual(at(55)!.key, at(65)!.key);
  assert.doesNotMatch(at(65)!.text, /115/);
  assert.match(at(125, { notified: ["family_caregiver", "dispatcher"] })!.text, /2 phút.*Bệnh viện cũng đã được báo.*115/);
  assert.equal(waitingNews({ alert: call({ createdAt: NOW - 9 * MIN }), answeredBy: caregiver }, NOW, t), null, "just answered");
  assert.equal(waitingNews({ alert: call({ status: "cancelled", createdAt: NOW - 9 * MIN }), answeredBy: null }, NOW, t), null);
});

test("today's calls are counted for the person who was named", () => {
  const people = [{ id: "p1", displayName: "Nguyễn Thị A" }, { id: "p2", displayName: "Trần Văn B" }];
  assert.deepEqual(named("hôm nay bà A gọi mấy lần", people).map((p) => p.id), ["p1"]);
  assert.deepEqual(named("trần văn b sao rồi", people).map((p) => p.id), ["p2"]);
  assert.deepEqual(named("hôm nay có mấy cuộc gọi", people), []);
  const alerts = [
    call({ id: "1", need: "pain", needDetail: "belly", createdAt: NOW - 60 * MIN, acknowledgedAt: NOW - 57 * MIN, status: "resolved" }),
    call({ id: "2", need: "pain", repeatCount: 2, createdAt: NOW - 30 * MIN }),
    call({ id: "3", patientId: "p2", createdAt: NOW - 10 * MIN, status: "resolved" }),
    call({ id: "4", createdAt: NOW - 24 * 60 * MIN }),
  ];
  const a = summaryText("hôm nay bà A gọi mấy lần", alerts, people, NOW, t);
  assert.match(a, /Nguyễn Thị A đã gọi 2 lần.*nhắc lại thêm 2 lần.*đau 2 lần.*3 phút.*13:35.*Còn 1/);
  assert.match(summaryText("hôm nay thế nào", alerts, people, NOW, t), /đã gọi 3 lần.*Nguyễn Thị A 2 lần, Trần Văn B 1 lần/);
  assert.match(summaryText("bà A gọi mấy lần", [], people, NOW, t), /Nguyễn Thị A chưa gọi/);
});

test("the clock", () => assert.equal(clockText(NOW, t), "Bây giờ là 14 giờ 5 phút, thứ tư ngày 23 tháng 12."));
