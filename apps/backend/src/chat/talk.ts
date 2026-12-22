import { plain } from "./plain.ts";

// Small talk and professional terms. SmartBot answers these like a colleague would, but never
// claims to be a person and never turns a definition into advice.

const re = (...p: string[]) => new RegExp(`^(?:${p.join("|")})$`);
const has = (...p: string[]) => new RegExp(` (?:${p.join("|")}) `);

/** Words people add around a short message without changing it: "chào bạn nha", "cảm ơn em nhiều". */
const FILLER = /(^| )(hom nay|bua nay|dao nay|toi nay|tu nhien|lun|luon|ghia|vai|xiu|troi|ban|em|anh|chi|chu|bac|con|chau|minh|toi|tui|bot|smartbot|smart|peep|oi|a|ah|nha|nhe|nhen|nghen|nhi|vay|the|ne|da|u|di|nhieu|lam|qua|ghe|that|day|do|hen|ha|hong)(?= |$)/g;

interface Talk {
  id: string;
  test: (full: string, core: string) => boolean;
  replies: string[];
}

const TALK: Talk[] = [
  {
    id: "insult",
    test: (q) =>
      has(
        "ngu (vay|the|qua|vl|vcl|nhu .*|ngoc|xuan|si)", "(do|bot|may|tra loi|noi) (.* )?ngu", "oc (cho|lon)", "do (dien|khung|khon|ngu|vo dung|rac)", "(dm|dmm|dcm|dkm|vcl|vl|vkl|clgt|cmm|cmn|dit|dit me|du ma|du me)", "nhu (cc|cac|cut|shit|hach)", "cc",
        "(may|bot) (bi )?(dien|khung|ngao)", "vo dung", "vo tich su", "im (di|mom)", "cut di", "mat day", "(bot|do|tra loi) te", "chan bot", "fuck( you)?", "shit", "stupid", "idiot", "dumb", "useless",
      ).test(q) && !/ ngu (quen|ngon|duoc|roi|chua|khong|say) /.test(q),
    replies: [
      "Mình trả lời chưa trúng ý bạn rồi, xin lỗi nhé. Bạn nói lại chỗ đang vướng, mình thử lần nữa.",
      "Mình biết bạn đang bực. Bạn đang kẹt ở bước nào, gõ ngắn gọn cho mình là được.",
      "Ừ, câu vừa rồi mình làm chưa tốt. Bạn cần hủy cuộc gọi, ghép máy hay xem cảnh báo?",
    ],
  },
  {
    id: "identity",
    test: (q) => has("(ban|em|may|cau|bot) la (ai|gi|nguoi|may|bot|chatgpt|robot|con gi)", "ban ten (gi|la gi)", "ten (ban|em) la gi", "nguoi hay may", "nguoi that", "nguoi hay bot", "who are you", "are you (a )?(human|real|bot)", "chatgpt", "ai tao ra (ban|em)").test(q),
    replies: ["Mình là SmartBot, bot hướng dẫn dùng PEEP, không phải người thật đâu. Hỏi về cảnh báo, ghép máy hay bàn giao ca thì mình rành. Chuyện sức khỏe thì bạn hỏi điều dưỡng giúp mình."],
  },
  {
    id: "ability",
    test: (q) => has("(ban|em|bot) (lam|giup|biet|tra loi|ho tro) (duoc )?(gi|nhung gi)", "(lam|giup) duoc (gi|nhung gi)", "hoi (duoc )?(gi|nhung gi)", "what can you do").test(q) && !has("peep giup", "app").test(q),
    replies: ["Bạn hỏi mình cách dùng PEEP là đúng chỗ: hủy cuộc gọi nhầm, ý nghĩa từng trạng thái, ghép điện thoại, thêm bệnh nhân, bàn giao ca. Mấy từ như EMG hay SBAR mình cũng giải thích được."],
  },
  {
    id: "worry",
    test: (_q, c) => re("(dang )?(lo|so|roi|hoang)( lang| so)?( cho (me|ba|bo|ong|vo|chong|nguoi nha))?", "lo( lang)? cho .{1,20}", "so (hai|co chuyen)").test(c),
    replies: ["Lo là phải thôi, chăm người bệnh đâu có nhẹ. Nếu thấy người nhà có gì khác thường, bạn báo điều dưỡng hoặc gọi 115 liền nha."],
  },
  {
    id: "tired",
    test: (_q, c) => re("(dang |thay )?(met( moi)?|buon( chan)?|chan( nan)?|stress|nan|ap luc|co don|kiet suc|oai|duoi)").test(c),
    replies: ["Nghe là biết bạn mệt rồi. Nếu được thì nhờ người khác trông giúp một lát để nghỉ nha. Còn nếu thấy trong người không ổn, bạn nói với điều dưỡng hoặc bác sĩ giúp mình."],
  },
  {
    id: "help",
    test: (_q, c) => re("(can )?(giup|ho tro)( do)?( voi| dum| gium)?", "can (giup|ho tro|hoi)( chut| ti)?", "(cho )?hoi( chut| ti| cai| cau)?( nay)?").test(c),
    replies: ["Mình nghe đây. Nếu có người đang nguy hiểm thì gọi 115 trước đã. Còn vướng gì trên app, bạn kể mình nghe."],
  },
  {
    id: "thanks",
    test: (_q, c) => re("(cam on|cam onn|camon|thank|thanks|thank you|thanks you|tks|cam on ban)( .{0,12})?").test(c) && !/^cam (bien|ung)/.test(c),
    replies: ["Không có gì đâu. Cần gì bạn cứ nhắn.", "Có gì đâu nè."],
  },
  {
    id: "praise",
    test: (_q, c) => re("(hay|gioi|tot|xin|dinh|tuyet( voi)?|thong minh|de thuong|cute|good( job)?|nice|great)").test(c),
    replies: ["Hì, cảm ơn bạn. Có gì chưa rõ thì hỏi tiếp nha."],
  },
  {
    id: "bye",
    test: (_q, c) => re("(tam biet|bye( bye)?|bai( bai)?|goodbye|hen gap lai|ngu_? ngon|good night|di ngu_?( day| thoi)?)( .{0,10})?", "thoi").test(c),
    replies: ["Chào bạn nha. Có gì cứ mở lên hỏi mình."],
  },
  {
    id: "howareyou",
    test: (_q, c) => re("(co )?khoe( khong| chua)?", "how are you", "an com chua", "dang lam gi").test(c),
    replies: ["Mình là bot nên lúc nào cũng khỏe. Bạn thì sao, hôm nay cần xem gì trên PEEP?"],
  },
  {
    id: "flirt",
    test: (q) => has("yeu (ban|em|may|bot)", "nguoi yeu chua", "lam nguoi yeu", "love you", "cuoi (em|anh|minh) (di|khong)").test(q),
    replies: ["Mình là bot nên chuyện này xin miễn. Hỏi mình về PEEP thì mình trả lời liền."],
  },
  {
    id: "sorry",
    test: (_q, c) => re("(xin loi|sorry|sr)( .{0,8})?").test(c),
    replies: ["Không sao đâu. Bạn đang cần gì?"],
  },
  {
    id: "laugh",
    test: (q) => /^ ?(ha|he|hi|ka|kk|ks|lol|lmao|hehe|haha|hihi|keke|hah|=)+[ahikesoln ]* ?$/.test(q.trim()),
    replies: ["Hihi. Có gì cần hỏi về PEEP không bạn?"],
  },
  {
    id: "ok",
    test: (_q, c) => re("(ok|oke|okay|okie|okla|uhm?|um|duoc( roi)?|hieu( roi)?|ro( roi)?|biet( roi)?|roi)").test(c),
    replies: ["Ok bạn. Vướng gì thì nhắn mình tiếp."],
  },
  {
    id: "hello",
    test: (q, c) => c === "" || c === "e" || re("(xin )?chao( buoi (sang|trua|chieu|toi))?( .{0,10})?", "(hi|hello|helo|hey|alo|a lo|hallo|good (morning|evening|afternoon))( .{0,10})?", "co ai (o do|khong)( .*)?", "test( test)?").test(c) || re(" ?(chao|hi|hello|alo) .{0,14}").test(q.trim()),
    replies: ["Chào bạn. Bạn đang cần hỏi gì về PEEP?", "Chào bạn, mình là SmartBot. Có cảnh báo cần xem hay vướng chỗ nào trên app thì hỏi mình nha."],
  },
];

/** Looser cues, used only when no help topic fits. Same ids as TALK, most specific first. */
const LOOSE: [string, RegExp][] = [
  ["insult", has("ngao( da)?", "chan (vai|vl|ghe|that|qua|the|may|bot)", "oc (ba dau|heo|bo)", "wtf", "nhu (cai may|con vet|robot|bo)", "khung", "xao( lon| cho)?", "nham nhi", "lam ram", "noi nham", "tra loi (sai|chan|do|te|gi ky|linh tinh|lung tung)", "bot (gi|kieu gi|do|ngu)", "phien", "buc( minh)?", "tuc( ghe| qua)?", "do hoi", "suck", "hell", "damn", "dien a", "khong hieu gi het", "vo duyen", "dot", "kem", "ngu", "cl", "ba lap", "noi nhieu", "cam mom", "tao (chui|dap)")],
  ["identity", has("(co phai|la) (nguoi|bot|robot|may|ai|tri tue nhan tao)", "bot (ha|a|dung khong)", "ten (gi|chi)", "may la", "danh tinh", "real person", "your name", "ai (dang )?(tra loi|noi chuyen|nhan tin)", "ai lam ra", "gioi thieu ban than")],
  ["ability", has("chuc nang cua (ban|em|bot|may)", "(ban|em|bot|may) (co the )?(lam|giup|biet) .{0,12}(gi|chi)", "biet lam gi", "your job", "help me with")],
  ["thanks", has("cam on", "cam ta", "doi on", "biet on", "da ta", "thanks", "thank", "thankiu", "thenkiu", "tks", "thks", "arigato")],
  ["bye", has("bye", "bai", "pp", "tam biet", "hen gap", "gap lai sau", "di ngu_?", "ngu_? ngon", "di (lam|truc|ve) (day|nha|nhe|a)", "see you", "see ya", "off (day|nha|nhe)", "hen (mai|bua khac|lan sau)")],
  ["flirt", has("yeu", "nguoi yeu", "thich (ban|em|cau|bot)", "hen ho", "de thuong ghe", "crush", "single", "co bo chua", "hun", "hon (cai|mieng)", "cuoi (anh|em|minh|tui)", "love")],
  ["worry", has("lo( lang)?", "lo qua", "so qua", "bat an", "hoang mang", "sot ruot", "worried", "scared", "nho nha")],
  ["tired", has("met( moi| nhoai| ghe| qua| lam| xiu)?", "tired", "exhausted", "stress(ed)?", "sad", "lonely", "buon( ghe| qua| lam)?", "nan( ghe| qua| long)?", "chan doi", "ap luc", "co don", "duoi( suc| qua)?", "kiet suc", "burn ?out", "tui than", "khoc", "muon nghi")],
  ["sorry", has("thu loi", "luc nay (minh|toi|em) nong", "xin loi", "xin loi nha", "sorry", "sr", "my bad", "loi tai (minh|toi|em)", "lo loi")],
  ["praise", has("hay (day|do|ghe|qua|that|the)", "gioi (day|do|ghe|qua|that|the)", "10 diem", "muoi diem", "xin (so|xo|that|qua|ghe|day)", "tuyet voi", "tuyet", "dinh( cao| qua)?", "qua da", "xuat sac", "tot (qua|lam|ghe|that)", "(good|great|nice|awesome|perfect|amazing)", "de thuong", "thong minh", "huu ich", "uy tin", "nhanh (ghe|the|qua|that)", "ung (ghe|qua|y)")],
  ["laugh", has("ha ?ha+", "hi ?hi+", "he ?he+", "ka?ka+", "kk+", "lol", "lmao", "mac cuoi", "buon cuoi", "cuoi (xiu|chet|vo bung|au)")],
  ["help", has("(cho )?hoi (xiu|chut|ti|cai|ty|cau)( .*)?", "(giup|ho tro|chi) (minh|toi|em|tui|voi|chi|anh)", "nho (ban|em|chut|ti)", "need help", "khong biet (lam sao|bat dau|hoi ai)", "roi qua", "can giup", "help")],
  ["hello", has("chao", "he lo", "helu", "heli", "hellu", "hello", "hallo", "hi", "hey", "alo", "e bot", "yo", "good (morning|evening|afternoon|day)", "hi hi", "co (ai|do) (o do|khong)", "nguoi dau", "ban oi", "em oi", "shop oi", "ad oi")],
  ["ok", has("ok+[a-z]{0,3}", "oki", "duoc roi", "hieu roi", "ro roi", "biet roi", "da hieu", "vang", "got it", "chuan( roi)?", "dung roi")],
];

/** A friendly answer to small talk, or null. The same message always gets the same wording. */
export function matchTalk(question: string, loose = false): { id: string; answer: string } | null {
  // "ngủ" (sleep) is not "ngu" (stupid).
  const q = plain(question.normalize("NFC").replace(/ngủ/gi, "nguu")).replace(/\bnguu\b/g, "ngu_");
  // Long messages carry a real question, even when they start with a greeting.
  if (!q || q.split(" ").length > 9) return null;
  const core = q.replace(FILLER, " ").replace(/\s+/g, " ").trim();
  const id = TALK.find((t) => t.test(` ${q} `, core))?.id ?? (loose ? LOOSE.find(([, r]) => r.test(` ${q} `))?.[0] : undefined);
  const t = TALK.find((x) => x.id === id);
  if (t) {
    const n = [...question].reduce((sum, ch) => sum + ch.codePointAt(0)!, 0);
    return { id: t.id, answer: t.replies[n % t.replies.length]! };
  }
  return null;
}

export interface Term {
  id: string;
  keys: string[];
  a: string;
}

/**
 * Professional terms, defined only: no advice, doses or diagnosis.
 * Sources: ASHA and NIDCD (AAC, aphasia, dysarthria), NINDS (locked-in syndrome), WHO (triage, SBAR),
 * AHRQ (SBAR, alarm fatigue), Sở Y tế TP.HCM (SBAR), PMC10931581 (surface EMG, MVC), PMC12408978 (bruxism).
 */
export const TERMS: Term[] = [
  { id: "aac", keys: ["aac", "giao tiep tang cuong", "giao tiep thay the", "augmentative"], a: "AAC là các cách giao tiếp bổ trợ hoặc thay cho lời nói: ra dấu, bảng hình, bảng chữ, máy phát giọng nói. Bảng \"Bạn cần gì?\" của PEEP cũng là một dạng như vậy, bệnh nhân chọn ô bằng một lần cắn." },
  { id: "emg", keys: ["emg", "semg", "dien co", "dien co be mat", "electromyography"], a: "EMG (điện cơ) là đo tín hiệu điện khi cơ co lại. EMG bề mặt chỉ cần dán điện cực lên da. PEEP dựa trên ý tưởng này để đọc cơ hàm, nhưng bản hiện tại đang dùng tín hiệu mô phỏng." },
  { id: "eeg", keys: ["eeg", "dien nao", "dien nao do", "song nao"], a: "EEG (điện não đồ) đo hoạt động điện của não bằng điện cực trên da đầu, còn EMG thì đo ở cơ. Phần EEG trên bảng điều phối là tín hiệu mô phỏng, chỉ để xem. Nó không dùng để chẩn đoán và chưa tạo cảnh báo." },
  { id: "mvc", keys: ["mvc", "nguong mvc", "co co toi da", "luc can toi da", "maximum voluntary contraction"], a: "MVC là mức co cơ mạnh nhất một người tự làm được, ví dụ cắn chặt hết sức. Người ta lấy nó làm mốc 100% để so các lần cắn khác." },
  { id: "threshold", keys: ["nguong", "nguong can", "nguong tin hieu", "threshold"], a: "Ngưỡng là mức tín hiệu phải vượt qua thì PEEP mới tính là một lần cắn. Mặc định nó nằm ở khoảng 60% từ lúc thả lỏng đến lúc cắn mạnh. Thấp quá thì dễ báo giả, cao quá thì cắn yếu bị bỏ sót." },
  { id: "calibration", keys: ["hieu chuan", "calibration", "can chinh"], a: "Hiệu chuẩn là đo mức thả lỏng và mức cắn mạnh của từng người, rồi từ đó đặt ngưỡng riêng. Mỗi người cắn mạnh yếu khác nhau nên không dùng chung một mức được." },
  { id: "masseter", keys: ["co can la gi", "co nhai", "masseter", "co ham"], a: "Cơ cắn (masseter) là cơ ở hai bên hàm, dùng để nhai và cắn chặt. Nó nằm sát da nên dễ đo tín hiệu bằng điện cực dán." },
  { id: "bruxism", keys: ["bruxism", "nghien rang", "tat nghien rang"], a: "Bruxism là hoạt động lặp lại của cơ hàm như nghiến hoặc siết răng, có thể xảy ra lúc ngủ hay lúc thức. Với PEEP thì nó dễ gây báo giả, nên người hay nghiến răng thường được đề xuất mẫu \"cắn – dừng – cắn\"." },
  { id: "lis", keys: ["khoa trong", "hoi chung khoa trong", "locked in", "lis"], a: "Hội chứng khóa trong là khi người bệnh vẫn tỉnh, vẫn nghe và hiểu, nhưng không cử động hay nói được. Nhiều người chỉ còn chớp mắt và đưa mắt lên xuống. Người không cắn chủ động được thì không dùng được cách gọi bằng cắn của PEEP." },
  { id: "aphasia", keys: ["aphasia", "that ngon", "mat ngon ngu"], a: "Thất ngôn (aphasia) là rối loạn ngôn ngữ do tổn thương não, làm khó nói, khó hiểu lời, khó đọc hoặc viết. Nó không có nghĩa là người đó kém thông minh đi." },
  { id: "dysarthria", keys: ["dysarthria", "loan van ngon", "roi loan van ngon", "kho phat am"], a: "Loạn vận ngôn (dysarthria) là khó nói vì các cơ dùng để nói bị yếu hoặc khó điều khiển. Khác với thất ngôn, vấn đề nằm ở cơ chứ không ở ngôn ngữ." },
  { id: "sbar", keys: ["sbar", "isbar"], a: "SBAR là khung bàn giao gồm bốn phần: Tình huống, Bối cảnh, Đánh giá, Đề nghị. Bản bàn giao ca của PEEP mới lo phần số liệu cuộc gọi, phần đánh giá thì người trực vẫn phải tự viết." },
  { id: "triage", keys: ["triage", "phan loai cap cuu", "phan luong"], a: "Triage là xếp thứ tự người bệnh theo mức cần can thiệp gấp. PEEP không làm việc này: bảng chỉ đưa ca khẩn và ca chờ lâu lên trước, còn đánh giá người bệnh là của nhân viên y tế." },
  { id: "alarmfatigue", keys: ["alarm fatigue", "alert fatigue", "met moi canh bao", "met moi vi bao dong", "met moi vi canh bao", "met moi do bao dong", "met moi bao dong", "nhon canh bao", "chai canh bao"], a: "Đó là khi nhân viên nghe quá nhiều báo động đến mức quen tai, rồi phản ứng chậm hoặc bỏ sót. PEEP đếm số lần báo giả của từng bệnh nhân cũng vì chuyện này." },
  { id: "accuracy", keys: ["do nhay", "do dac hieu", "sensitivity", "specificity", "duong tinh gia", "am tinh gia", "false negative"], a: "Độ nhạy là trong các lần gọi thật, máy bắt được bao nhiêu. Độ đặc hiệu là khi không ai gọi, máy im được bao nhiêu. Báo giả là dương tính giả, còn bỏ sót một lần gọi thật là âm tính giả. PEEP chưa có số đo trên bệnh nhân thật." },
  { id: "codeblue", keys: ["code blue", "bao dong xanh"], a: "Code blue là mã báo động nhiều bệnh viện dùng khi có người ngưng tim hoặc ngưng thở. PEEP không phát mã này. Gặp tình huống đó thì làm theo quy trình của viện, ở ngoài thì gọi 115." },
  { id: "emr", keys: ["emr", "his la gi", "his viet tat", "his nghia", "his va", "va his", "he thong his", "hl7", "fhir", "benh an dien tu", "ho so benh an"], a: "HIS là phần mềm quản lý bệnh viện, EMR là bệnh án điện tử, còn HL7 và FHIR là chuẩn để các hệ thống trao đổi dữ liệu. PEEP chưa nối với hệ thống nào trong số này." },
  { id: "ventpeep", keys: ["peep may tho", "peep cua app", "peep tren may tho", "peep cua may tho", "may tho", "peep tho may", "peep trong may tho", "peep trong y khoa", "positive end expiratory pressure", "ap luc duong cuoi ky tho ra"], a: "Trùng tên thôi. Trong thở máy, PEEP là áp lực dương cuối kỳ thở ra. PEEP ở đây là app gọi giúp bằng cách cắn, không điều khiển hay đọc số máy thở." },
];

const ASKS_MEANING = has("la gi", "la j", "nghia la( gi| sao)?", "nghia gi", "co nghia", "dinh nghia", "viet tat", "giai thich", "khac gi", "khac nhau", "what is", "what s", "what does", "define", "meaning", "la sao", "la cai gi", "la the nao", "(la|nghia la) (cai )?(chi|j)", "la co nao", "la chuan gi", "la cai (quai|khi|con) gi", "giong nhau", "tu (gi|nao)", "la (sao|cai chi|thu gi|kieu gi|benh gi|mot loai gi)", "mean", "khac( nhau)? (cho nao|sao|the nao)", "phan biet", "hieu (the nao|sao|don gian)", "nghia");
// A definition is fine; the same word about a particular person is not.
const ABOUT_SOMEONE = has("(me|ba|bo|ong|vo|chong|con) (toi|em|minh|tui|con|bi)", "bi", "chua", "dieu tri", "nen", "uong", "thuoc", "cai dat", "bao nhieu", "chua sao", "cach chua", "chua het", "het benh", "lam sao (het|khoi|do)", "my (father|mother|dad|mom)", "treat");

/** A professional term the question asks the meaning of, or null. */
export function matchTerm(question: string): Term | null {
  const q = ` ${plain(question)} `;
  const short = q.trim().split(" ").length <= 3;
  if ((!short && !ASKS_MEANING.test(q)) || ABOUT_SOMEONE.test(q)) return null;
  let best: Term | null = null;
  let len = 0;
  for (const t of TERMS) for (const k of t.keys) if (k.length > len && q.includes(` ${k} `)) (best = t), (len = k.length);
  return best;
}
