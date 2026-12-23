import type { NeedDetailId, NeedId } from "@peep/types";

// What a spoken sentence, or a cry, is allowed to do. Pure code, no microphone here.
//
// The rule behind every choice: a mistake may cause one call too many, never one too few.
// So a call for help starts a countdown that goes ahead unless someone stops it, while
// cancelling a call or taking a case always needs a finger on a button.

export type Heard =
  | { kind: "call"; need?: NeedId; detail?: NeedDetailId; seconds: number }
  | { kind: "need"; need: NeedId; detail?: NeedDetailId }
  /** Heard "cancel" or "not needed": point at the button, never cancel by voice. */
  | { kind: "stop" }
  /** Heard "I'm coming": ask which case and wait for a tap. */
  | { kind: "coming" }
  | { kind: "dial115" }
  /** `unsure`: said to "PEEP ơi" but not understood; it may be a plea. */
  | { kind: "question"; text: string; unsure?: true }
  | { kind: "nothing" };

export function plain(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const has = (...p: string[]) => new RegExp(` (?:${p.join("|")}) `);

const NOT_NEEDED = has(
  "khong can (goi|cuu|giup|nua|dau)( .*)?", "khong phai (goi )?(cuu|giup)", "dung (co )?(goi|cuu|keu)", "khong (co )?(goi|keu) (cuu|dau|gi)", "(goi|bam|noi|bao|an) (nham|lon)", "nham( roi| nham)?", "khoi (can |phai )?(keu|goi|bao|qua|toi)", "tat di", "ngung lai", "thoi thoi", "lo tay", "bo di", "dung (co )?bao", "huy( bo)?( .*)?", "thoi khoi", "khong sao( dau)?", "on roi", "do not call", "don t call", "cancel", "false alarm", "never mind", "i m (ok|okay|fine)", "no help",
);
// The person may be in danger: a refusal in the same breath does not count.
const DANGER = has("kho tho", "khong tho( duoc| noi)?", "ngat tho", "nghet tho", "ngung tho", "bat tinh", "ngat xiu", "xiu( roi)?", "co giat", "chay mau( .*)?", "sap ngat", "chong mat", "(te|nga) (xuong|roi|tu|trong|ngoai|cau thang|o)( .*)?", "ong (tho|dan|truyen)( .*)? (tuot|roi|sut|tut)( ra)?", "chay (roi|nha)", "co khoi", "dien giat", "tim tai", "hoc( .*)?", "sac( .*)?", "tim (het |ngat )?(ca )?(mat|moi|nguoi)( .*)?", "can t breathe", "cannot breathe", "not breathing", "choking", "bleeding", "unconscious");
const HELP = has("cuu", "cuu (toi|voi|em|con|minh|me|ba|bo|ong)", "goi cuu", "keu cuu", "goi lai", "call again", "cap cuu", "giup (toi|voi|em|con|minh|do)", "can giup", "can (nguoi )?(giup|ho tro)", "(goi|keu) (y ta|dieu duong|bac si|nguoi|benh vien|ho)", "bao (y ta|dieu duong|bac si|benh vien)", "nguy (hiem|kich|cap)", "khong on( dau)?", "goi ai( do)?( di)?", "khan cap", "sos", "help( me)?", "emergency", "call (the )?(nurse|doctor|for help)", "need help");
const CALL_115 = has("(goi|keu|bam|quay so) (so )?(115|mot mot nam|cap cuu 115|mot tram muoi lam)", "call (115|an ambulance)", "(goi|keu) xe (cap cuu|cuu thuong)", "mot tram muoi lam", "goi cap cuu");
const COMING = has("(toi|minh|em|con|anh|chi|chau) (dang |se )?(den|toi|qua|ve|chay qua|chay ve|len)( ngay| lien| day| roi)?", "dang (den|toi|qua|tren duong)", "(tui|tau|toi|minh|em|con|anh|chi|chau) (vo|vao|sang|chay|xuong)( .*)?", "(tui|tau) (den|toi|qua|ve|len)( .*)?", "(qua|toi|den|vo|sang) (lien|ngay|chu|day|gio)", "(nua|phut) (toi|tui|em|minh|con) (co mat|toi|den|qua)", "(toi|tui|em|minh|con|chi|anh) (xu ly|nhan|lo) (ca|vu|cho|canh)( .*)?", "nhan (ca|canh bao)", "(sap|gan) (toi|den)( .*)?", "co mat (lien|ngay)", "(em|toi|tui|minh|con|chau) (dang )?(len|xuong|trong) thang may( .*)?", "de (toi|tui|em|minh|con) di( .*)?", "de (toi|minh|em|con) (lo|qua|len)", "(i m|i am) (coming|on my way)", "on my way");
const ASKS = has("sao", "gi", "the nao", "o dau", "bao lau", "khi nao", "tai sao", "ai", "may", "bao nhieu", "la sao", "lam sao", "duoc khong", "phai khong", "co khong", "co .* khong", "what", "how", "why", "when", "who", "where");

const HOW_TO = has("cach", "huong dan", "la gi", "the nao", "bang gi", "bao lau", "khi nao", "luc nao", "o dau", "lam sao", "de lam gi", "vao dau", "de dau", "cho nao", "nut nao", "co .* (khong|hong|hon|ko)", "what", "how");
const PAST = has("tuan truoc", "thang truoc", "hom qua", "hom truoc", "hoi (truoc|nho|xua|do)", "ngay xua", "nam ngoai", "lan truoc", "yesterday");
const CHAT = has("tren (ti vi|tivi|phim)", "(ti vi|tivi|phim) (dang )?(chieu|co)", "nghe dien thoai", "chao", "alo", "xin chao", "cam on", "ok", "da", "vang", "hello", "hi", "thank you", "thanks");

const NEEDS: [NeedId, RegExp][] = [
  ["breath", has("kho tho", "khong tho( duoc| noi)?", "nghet (tho|dom)", "ngat tho", "hut dom", "dom", "tuc nguc", "breathe", "breathing", "choking")],
  ["pain", has("dau", "nhuc", "dau qua", "xot", "pain", "hurts?")],
  ["thirst", has("khat( nuoc)?", "kho (moi|mieng|co)", "uong nuoc", "nuoc uong", "(ngum|mieng|ly|coc|chut|xiu) nuoc", "thirsty", "water")],
  ["toilet", has("di (ve sinh|tieu|tieu tien|cau|ngoai|te|i)", "ve sinh", "thay (ta|bim)", "uot (het )?(ta|bim|quan)( .*)?", "mac (tieu|cau|ia|dai|te)", "buon (tieu|di ve sinh|te|ia|dai)", "toilet", "bathroom")],
  ["position", has("doi tu the", "tro (minh|nguoi)", "lat nguoi", "moi (lung|nguoi|co|vai)", "nam (ngua|nghieng)", "do day", "ngoi day", "nam (mot ben|lau|hoai)( .*)?", "te (het|chan|tay|lung|nguoi)( .*)?", "turn me", "move me")],
  ["temperature", has("nong( qua)?", "lanh( qua)?", "ret( qua)?", "dap (men|chan)", "bat (quat|may lanh)", "tat (quat|may lanh)", "too (hot|cold)", "cold", "hot")],
  ["other", has("doi bung", "doi qua", "ngua( .*)?", "hungry")],
  ["fear", has("so( qua| lam)?", "lo( lang| qua)?", "hoang( so)?", "dung bo", "co ai (khong|o day)( .*)?", "o (lai )?(voi|cung) (toi|em|con|minh)", "scared", "afraid")],
];

/** "Đau" is pain and "đâu" is where; "sợ" is fear and "số" is a number. Speech engines do write the marks. */
const TONES: Record<string, string[]> = { dau: ["đau"], so: ["sợ"], lo: ["lo"], nong: ["nóng"], lanh: ["lạnh"], cuu: ["cứu"], khat: ["khát"], hoang: ["hoảng"], ret: ["rét"], dom: ["đờm", "đàm"], xiu: ["xỉu"], huy: ["hủy", "huỷ"], nham: ["nhầm"], den: ["đến"], ai: ["ai"], may: ["mấy", "máy"] };

function marked(s: string): string {
  const words = s.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // "Số quá" is "sợ quá" misheard: nobody says a number that way.
  return ` ${s.toLowerCase().normalize("NFC").includes("số quá") ? "so qua " : ""}${words.map((w) => { const p = plain(w); return p !== w && TONES[p] && !TONES[p].includes(w) ? "_" : p; }).join(" ")} `;
}

export interface Listener {
  role: "patient" | "caregiver";
  /**
   * "call": the person tapped the button for calling, so words we do not understand still
   * start a call, with a longer countdown. "ask": they tapped the microphone of SmartBot.
   * "wake": they said "PEEP ơi", which may be the start of a chat. Words we do not understand are
   * asked about before anyone is called.
   */
  purpose?: "call" | "ask" | "wake";
  /** The patient already has an open call. */
  open?: boolean;
}

/** Longer for ordinary calls, shorter when the words describe danger. */
export const COUNTDOWN = 5;
export const COUNTDOWN_DANGER = 3;
/** When the words were not understood. */
export const COUNTDOWN_UNSURE = 10;

/** Decide what one utterance means. `alternatives` holds the engine's guesses, best first. */
export function interpret(alternatives: string[], who: Listener): Heard {
  const h = decide(alternatives, who);
  const detail = (h.kind === "call" || h.kind === "need") && h.need ? alternatives.map((s) => readDetail(h.need!, s)).find(Boolean) : undefined;
  return detail ? ({ ...h, detail } as Heard) : h;
}

function decide(alternatives: string[], who: Listener): Heard {
  const all = alternatives.map((s) => s.trim()).filter(Boolean);
  if (all.length === 0) return { kind: "nothing" };
  const best = marked(all[0]!);
  const words = ` ${plain(all[0]!)} `;
  const danger = all.some((s) => DANGER.test(marked(s)));

  if (who.role === "caregiver") {
    if (CALL_115.test(best) && !NOT_NEEDED.test(best) && !HOW_TO.test(words)) return { kind: "dial115" };
    // Only the engine's first guess may offer to take a case, and never a question.
    if (COMING.test(best) && !ASKS.test(words) && !/ (khong|chua|dung) /.test(best)) return { kind: "coming" };
    return { kind: "question", text: all[0]! };
  }

  const need = NEEDS.find(([, r]) => r.test(best))?.[0];
  if (danger) return who.open ? { kind: "need", need: "breath" === need ? "breath" : (need ?? "other") } : { kind: "call", need, seconds: COUNTDOWN_DANGER };
  // "Có ai tới chưa?" is about the call, not a new one.
  const local = topicOf(all[0]!, "patient");
  if (!need && !PLEA.test(words) && (local === "status" || local === "clock")) return { kind: "question", text: all[0]! };
  // "Gọi cứu bằng cách nào?" is a question. "Cứu tôi, sao không ai tới?" is a call.
  if (/ (ti ?vi|phim) .*(cuu|goi) /.test(words)) return { kind: "question", text: all[0]! };
  if (HOW_TO.test(words) && (!need || / (nut|bam) /.test(words))) return { kind: "question", text: all[0]! };
  if (NOT_NEEDED.test(best)) return { kind: "stop" };
  // A story about another day is not a call, unless it runs up to now.
  if (PAST.test(best) && !/ ((toi|den|gio) (gio|nay)|qua) /.test(best.replace(" hom qua ", " "))) return { kind: "question", text: all[0]! };
  const asks = ASKS.test(words);
  // Any of the guesses is enough to start a call: one call too many can be stopped.
  const help = all.some((s) => HELP.test(marked(s)));
  if (help) return who.open ? (need ? { kind: "need", need } : { kind: "call", seconds: COUNTDOWN }) : { kind: "call", need, seconds: COUNTDOWN };
  if (need && (!asks || / (toi|em|con|tui|minh|qua) /.test(best))) return who.open ? { kind: "need", need } : { kind: "call", need, seconds: COUNTDOWN };
  if (who.purpose === "call" && !who.open && !asks && !CHAT.test(best)) return { kind: "call", seconds: COUNTDOWN_UNSURE };
  if (who.purpose === "wake" && !who.open && !asks && !CHAT.test(best)) return { kind: "question", text: all[0]!, unsure: true };
  return { kind: "question", text: all[0]! };
}

// ---------- Conversation ----------

const PLEA = has("(cuu|giup) (toi|voi|em|con|minh|me|ba|bo|ong|tui)", "sao (khong|chua) ai .*");
const STATUS = has(
  "co ai (toi|den|qua|nhan|nghe|biet|tra loi)( .*)? chua", "ai (dang |se |sap )?(toi|den|qua)", "(lau|cham) (qua|vay|the)( .*)?", "bao lau nua", "(doi|cho)( duoc)? bao lau", "(cuoc goi|tinh hinh|tinh trang)( .*)?", "(benh vien|con|chau|nguoi nha|y ta|dieu duong|bac si|vo|chong) (da )?(biet|nhan|hay|toi|den|toi noi)( .*)? chua", "da goi( .*)? chua", "is (anyone|someone|help) coming", "who is coming", "how long",
);
const STATUS_END = / (toi|den|gui|bao|nhan|goi|qua)( duoc)? chua( (vay|ha|nhi|ta|roi|a|the))? $/;
const CLOCK = / (may gio( roi)?|(hom nay|bua nay)( la)? (thu may|ngay may|ngay bao nhieu|ngay gi)|thu may|what time is it|what day is it)( (vay|ha|nhi|ta|roi|a|the|em|con|peep))* $/;
const SUMMARY = has("tom tat", "may (lan|cuoc|ca)( .*)?", "bao nhieu (lan|cuoc|ca)( .*)?", "hom nay (the nao|sao|ra sao|co gi|co chuyen gi)", "(co gi|chuyen gi) (moi|hom nay)", "lan (cuoi|gan nhat|moi nhat)( .*)?", "hay (can|goi) gi( .*)?", "(hom nay|bua nay) .*(goi|can)( .*)?", "summary", "how many (calls|times)( .*)?");
/** The state of someone's health is not something to count. */
const HEALTH = has("benh tinh", "thuoc", "huyet ap", "sot", "suc khoe", "chan doan", "lieu", "vien");
const BYE = / (thoi|thoi nha|thoi duoc roi|duoc roi|du roi|vay thoi|vay du roi|het roi|khong (can |hoi |co )?(nua|gi nua|gi|con gi)( nua)?|(da )?cam on( .*)?|tam biet|bye|im( di| lang)?|dung (noi|nghe)( nua)?|ngung( lai)?|nghi di|ngu di|stop|thank you|thanks|goodbye) $/;

export type Topic = "status" | "summary" | "clock" | "bye";
/** Questions the phone answers itself, from the app's own data or its clock. */
export function topicOf(text: string, role: "patient" | "caregiver"): Topic | null {
  const s = ` ${plain(text)} `.replace(/ (peep|pip|bip) (oi|a) /, " ").replace(/ (nha|nhe|a|nghe|luon) $/, " ");
  if (BYE.test(s) && s.split(" ").length <= 8 && s.indexOf(s.match(BYE)![1]!) <= 4) return "bye";
  if (CLOCK.test(s)) return "clock";
  if (role === "patient") return STATUS.test(s) || STATUS_END.test(s) ? "status" : null;
  return SUMMARY.test(s) && !HEALTH.test(s) ? "summary" : null;
}

/** An answer to "Bạn có cần gọi người tới giúp không?". Null when it is not clear. */
export function yesNo(alternatives: string[]): "yes" | "no" | null {
  for (const raw of alternatives) {
    const n = raw.normalize("NFC").toLowerCase();
    const s = plain(raw);
    if (/^(da |a |u |um |o )*(khong|khoi|thoi|no|ko|hong)( (can|phai|sao|co|gi|dau|a|nha|cam on|goi|nua|em|con|di|dang))*$/.test(s) || /^đừng( |$)/.test(n)) return "no";
    if (/^(co|u|uh|um|uhm|ua|o|vang|da|goi|can|ok|okay|yes|yeah|roi|phai|giup|lam on|please)( (co|a|di|chu|nha|phai|goi|can|giup|lien|ngay|toi|voi|em|con|di|vang|u))*$/.test(s) || /^đúng( |$)/.test(n)) return "yes";
  }
  return null;
}

// Marks matter here: "đầu" is the head, "đâu" is where and "đau" is pain.
const DETAILS: [NeedId, NeedDetailId, RegExp][] = [
  ["pain", "throat", / (họng|cuống họng|throat) /],
  ["pain", "head", / (đầu|trán|thái dương|head) /],
  ["pain", "chest", / (ngực|tim|chest) /],
  ["pain", "belly", / (bụng|bao tử|dạ dày|dạ dầy|belly|stomach) /],
  ["pain", "back", / (lưng|cột sống|xương cụt|hông|mông|back) /],
  ["pain", "limb", / (tay|chân|vai|gối|đùi|cổ|arm|leg) /],
  ["temperature", "hot", / (nóng|nực|bức|hot) /],
  ["temperature", "cold", / (lạnh|rét|ớn|cold) /],
  ["toilet", "change", / (tã|bỉm|ướt|thay|change) /],
  ["toilet", "go", / (vệ sinh|tiểu|tiện|cầu|đái|ỉa|mắc|buồn|đi|toilet|bathroom) /],
  ["position", "left", / (trái|left) /],
  ["position", "right", / (bên phải|phải|right) /],
  ["position", "sit", / (ngồi|dậy|sit) /],
];
/** The second answers a need can have, in the order of the buttons. */
export const detailsOf = (need: NeedId): NeedDetailId[] => DETAILS.filter(([n]) => n === need).map(([, d]) => d);
export function readDetail(need: NeedId, text: string): NeedDetailId | undefined {
  const s = ` ${text.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ")} `.replace(/ không phải /g, " ");
  return DETAILS.find(([n, , r]) => n === need && r.test(s))?.[1];
}

// ---------- Three cries ----------

export interface CryOptions {
  /** How much louder than the room a cry must be, in dB. */
  aboveRoom: number;
  /** How much louder than recent talking, TV or machines, in dB. */
  aboveRecent: number;
  minMs: number;
  maxMs: number;
  minGapMs: number;
  maxGapMs: number;
  count: number;
}

export const CRY: CryOptions = { aboveRoom: 15, aboveRecent: 6, minMs: 300, maxMs: 2500, minGapMs: 250, maxGapMs: 2500, count: 3 };

/**
 * Listens for three separate loud sounds, for people who cannot form words. Works on loudness
 * only: no words are recognised, nothing is recorded and nothing leaves the phone.
 * Feed it one level (dBFS) with its time; it answers with how many cries it has counted.
 */
export function cryDetector(o: CryOptions = CRY) {
  let history: { t: number; db: number }[] = [];
  let quiet: number | null = null;
  let recent = -Infinity;
  let from: number | null = null;
  let lastEnd: number | null = null;
  let below: number | null = null;
  let cries = 0;
  const reset = () => ((cries = 0), (lastEnd = null), (from = null), (below = null));

  return {
    reset,
    push(t: number, db: number): { cries: number; call: boolean } {
      // The room is measured only between cries, so the cries do not raise their own bar.
      if (cries === 0 && from == null) {
        history.push({ t, db });
        history = history.filter((x) => t - x.t <= 20_000);
        const sorted = history.map((x) => x.db).sort((a, b) => a - b);
        quiet = sorted[Math.floor(sorted.length * 0.2)]!;
        recent = sorted[Math.floor(sorted.length * 0.8)]!;
      }
      if (quiet == null || history.length < 10) return { cries, call: false };
      const loud = db >= Math.max(quiet + o.aboveRoom, recent + o.aboveRecent, -50);
      if (loud) {
        if (from == null) {
          if (lastEnd != null && t - lastEnd < o.minGapMs) reset(); // one long noise, not separate cries
          from = t;
        }
        below = null;
        if (t - from > o.maxMs) {
          // A steady noise such as a vacuum cleaner: let it become the room.
          reset();
          history.push({ t, db });
        }
      } else if (from != null) {
        below ??= t;
        // A dip shorter than 120 ms is still the same cry.
        if (t - below >= 120) {
          if (below - from >= o.minMs) {
            cries += 1;
            lastEnd = below;
          }
          from = null;
          below = null;
          if (cries >= o.count) {
            reset();
            return { cries: o.count, call: true };
          }
        }
      } else if (lastEnd != null && t - lastEnd > o.maxGapMs) reset();
      return { cries, call: false };
    },
  };
}
