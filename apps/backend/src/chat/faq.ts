import { plain } from "./plain.ts";

export { plain };

// What "Hỏi PEEP" can answer without any model: how to use PEEP. Every answer
// here is about the product, never about the patient's health.

export interface FaqEntry {
  id: string;
  /** Phrases that point to this entry, without diacritics. Matched on whole words; longer ones count more. */
  keys: string[];
  q: string;
  a: string;
}

export const FAQ: FaqEntry[] = [
  {
    id: "what",
    keys: ["prototype", "medical product", "medical device", "xai cho ai", "dung cho ai", "danh cho ai", "app co hop", "gia lap", "mo phong", "la cai gi", "how does it work", "peep la gi", "hoat dong ra sao", "hoat dong the nao", "gioi thieu", "dung de lam gi", "peep giup", "thay duoc 115", "thay 115", "thiet bi y te", "san pham nay", "giai quyet van de", "peep khac", "khac gi", "what is peep", "peep", "app nay", "cai nay"],
    q: "PEEP là gì?",
    a: "PEEP giúp người không nói được, không dùng tay được gọi người đến giúp bằng một kiểu cắn riêng. Cảm biến ở hàm nhận ra kiểu cắn đó rồi báo cho người chăm và bệnh viện. Đây mới là bản thử nghiệm, cảm biến còn đang mô phỏng. PEEP không phải thiết bị y tế và không thay số cấp cứu 115.",
  },
  {
    id: "status",
    keys: ["bao dong hoi nay", "toi dau roi", "ambulance", "been sent", "lam sao biet", "co ai thay", "xe cuu thuong", "xe di chua", "xem o dau ca", "da dong", "dang xu ly", "tinh trang", "dispatched", "trang thai", "da nhan", "da dieu xe", "dieu xe", "da xu ly", "chu moi", "ghi moi", "van moi", "chu khan", "mau do", "mau vang", "dong ca", "ket qua nao", "status"],
    q: "Các trạng thái cảnh báo nghĩa là gì?",
    a: "Mới là chưa ai nhận. Đã nhận là có người đang xử lý. Đã điều xe là nhân viên đã gọi xe cấp cứu. Đã xử lý là ca đã đóng, kèm kết quả: cấp cứu thật, báo giả hoặc thử nghiệm. Còn Hủy (báo giả) là bệnh nhân tự hủy trong vài giây đầu.",
  },
  {
    id: "cancel",
    keys: ["bam lon", "con huy duoc", "tat cai bao", "thu hoi", "abort", "undo", "bam choi", "can nham", "lo can", "dung cuoc goi", "tat canh bao", "huy", "nham", "bam nham", "goi nham", "lo tay", "lo bam", "lo goi", "rut lai", "het gio huy", "huy cuoc goi", "cancel", "by mistake"],
    q: "Lỡ gọi nhầm thì sao?",
    a: "Hủy được trong vài giây đầu sau khi gọi. Bệnh nhân nghiến giữ lâu (mẫu hủy) hoặc bấm nút Hủy trên app, cảnh báo sẽ chuyển thành báo giả. Quá thời gian đó thì không hủy được nữa, PEEP luôn giữ cuộc gọi để không bỏ sót ca thật.",
  },
  {
    id: "false",
    keys: ["chon ket qua bao gia", "gia voi thu", "that gia thu", "ghi la bao gia", "ghi bao gia", "chewing", "false positive", "bao gia", "bao dong gia", "false alarm", "bao nham", "it bao nham", "tu bao", "bao hoai", "bao lien tuc", "keu hoai", "bao lung tung", "keu bao dong", "may bao", "nhai", "nghien rang", "noi chuyen", "ho co lam", "giam bao gia"],
    q: "Báo giả là gì?",
    a: "Là lúc máy báo mà bệnh nhân không cần giúp, ví dụ do nhai, nói hay nghiến răng khi ngủ. PEEP đếm số lần báo giả để bác sĩ xem lại mẫu gọi, chứ không tự đổi mẫu.",
  },
  {
    id: "escalate",
    keys: ["chuyen cap", "khong nghe chuong", "nguoi khac biet", "khong bat may", "ai lo", "no one", "no answer", "escalation", "khong co ai", "khong phan hoi", "bao lau thi", "leo thang", "khong ai nhan", "khong ai tra loi", "khong ai nghe", "khong ai truc", "khong ai", "chuyen len", "tu chuyen", "bao len benh vien", "benh vien duoc bao", "benh vien", "ngu quen", "khong thay canh bao", "khong bam nhan", "khong nhan", "escalat", "nobody"],
    q: "Nếu không ai nhận thì sao?",
    a: "Tùy bệnh nhân. Người phụ thuộc cao thì PEEP báo cả người chăm lẫn bệnh viện ngay từ đầu. Các bệnh nhân khác thì báo người chăm trước, nếu không ai nhận trong thời gian quy định thì cảnh báo tự chuyển lên bệnh viện. Ca khẩn chưa có người nhận thì bảng điều phối nhắc lại mỗi phút.",
  },
  {
    id: "ack",
    keys: ["cung nhan", "hai nguoi nhan", "dang toi", "tiep nhan", "tiep nhan ca", "acknowledging", "stop the escalation", "xac nhan cua", "nhan roi", "toi dang den", "dang den", "bam nhan", "nhan canh bao", "xac nhan", "nguoi nhan", "nhan ca", "cung bam", "acknowledge", "on my way"],
    q: "Bấm \"Tôi đang đến\" để làm gì?",
    a: "Bấm để mọi người biết đã có người lo ca này. Bệnh nhân cũng thấy dòng \"Đã có người nhận, đang đến\" trên màn hình. PEEP ghi lại người bấm đầu tiên. Ca đã đóng rồi thì bấm cũng không mở lại.",
  },
  {
    id: "need",
    keys: ["di ve sinh", "chon o dau", "muon di ve sinh thi", "nhu cau co", "bang nhu cau", "cac lua chon", "danh sach cac lua chon", "chon lon", "picks", "on the board", "hard to breathe", "doi lai duoc", "chon lai", "muc kho tho", "muc dau", "bang ban can gi", "nhu cau", "can gi", "bang ban can gi", "o sang", "o dau trong bang", "o dau tren bang", "o nong", "o lanh", "nong lanh", "nut kho tho", "o kho tho", "cham thay", "bam thay", "chon khat", "bao dau", "o khat", "may o", "need board"],
    q: "Bảng \"Bạn cần gì?\" dùng thế nào?",
    a: "Gọi xong, 8 ô nhu cầu sẽ sáng lần lượt. Bệnh nhân cắn một lần khi ô mình cần đang sáng, người bên cạnh có thể chạm thay. Người chăm và bảng điều phối thấy ngay. Chọn nhầm thì chọn lại được.",
  },
  {
    id: "pattern",
    keys: ["can mot phat", "can lien tuc", "nhip can", "gia lap can", "yeu co ham", "mau can de goi", "can kieu gi", "can kieu", "can sao", "can de goi", "can ra sao", "bite sequence", "can cam bien", "it bao nham nhat", "mau goi", "mau can", "doi mau", "kieu can", "kieu can nao", "mau cuu", "can hai lan", "can may cai", "can may lan", "can the nao", "can dung can", "can yeu", "can manh", "duyet mau", "chon mau", "bite", "pattern"],
    q: "Mẫu gọi cứu được chọn thế nào?",
    a: "VNPT AI (đang mô phỏng) thử các mẫu trên tín hiệu của từng bệnh nhân rồi đề xuất mẫu ít báo giả nhất. Người hay nghiến răng thì hợp với \"cắn – dừng – cắn\". Bác sĩ hoặc điều dưỡng duyệt mẫu trước khi dùng.",
  },
  {
    id: "device",
    keys: ["rot ra", "cup dien", "cam bien rot", "tuot cam bien", "cam bien nay", "im re", "disconnected", "cam bien", "mat ket noi", "ngat ket noi", "het pin", "pin", "thiet bi", "deo o dau", "mat mang", "mat wifi", "rot mang", "offline", "tin hieu", "sac", "sensor", "battery"],
    q: "Cảm biến mất kết nối hoặc yếu pin thì sao?",
    a: "PEEP báo cho người chăm khi cảm biến mất kết nối hoặc pin yếu, còn bảng điều phối ghi rõ là dữ liệu đang cũ. Lúc đó bạn qua xem bệnh nhân trực tiếp nha.",
  },
  {
    id: "handover",
    keys: ["giao ca", "shift", "shift change", "shift report", "on duty", "happened overnight", "catch up", "overnight", "nguoi sau", "nhan ca truc", "tom tat ca", "vao ca", "ban giao", "tong ket", "ca truc", "bao cao", "doi ca", "doi ca thi chuyen thong tin", "het ca", "ca sau", "ca truoc", "giao ca", "handover"],
    q: "Bản bàn giao ca lấy từ đâu?",
    a: "PEEP lấy từ các cảnh báo trên bảng điều phối: số cuộc gọi, bao lâu thì có người nhận, số báo giả và nhu cầu bệnh nhân đã báo. Phần này không dùng AI tạo sinh. Người trực vẫn cần kiểm tra lại trước khi bàn giao.",
  },
  {
    id: "privacy",
    keys: ["nghe len", "mic", "bi lo khong", "bi lo so", "ban cho", "dem ban", "ai xem duoc", "nhin thay ho so", "xem ho so", "xem duoc", "lich su ai", "theo doi toi", "thong tin nha", "chia se", "personal", "private", "du lieu", "rieng tu", "bao mat", "thong tin cua", "chuyen thong tin", "bi lo", "dong y", "gui ten", "cong khai", "bi cong khai", "lo so dien thoai", "luu o dau", "privacy", "data"],
    q: "Dữ liệu được dùng thế nào?",
    a: "Bản thử nghiệm chỉ dùng dữ liệu mô phỏng, nên bạn đừng nhập thông tin bệnh nhân thật. Sau này có bản thật thì phải được bệnh nhân hoặc người nhà đồng ý, theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025.",
  },
  {
    id: "pair",
    keys: ["ghep may moi", "go may cu", "mat dien thoai", "link the phone", "linked to", "patient s phone", "ma do", "ma nay", "dung lai", "ket noi may", "lien ket", "pairing code", "pair code", "ghep", "ma 6 so", "ma sau so", "ma ghep", "ma khong dung", "ma het han", "mot ma", "tao ma", "nhap ma", "lay ma", "doi dien thoai", "ket noi dien thoai", "het han", "pair", "6 digit"],
    q: "Ghép điện thoại bệnh nhân thế nào?",
    a: "Trên app người chăm, mở tab Bệnh nhân, chọn bệnh nhân rồi bấm tạo mã ghép. Qua điện thoại bệnh nhân, chọn \"Tôi là bệnh nhân\" và nhập mã 6 số. Mã dùng một lần, hết hạn sau 10 phút. Bạn tạo mã mới thì mã cũ hết dùng được.",
  },
  {
    id: "addpatient",
    keys: ["them duoc may benh nhan", "second patient", "register a second patient", "xoa bot nguoi benh", "xoa benh nhan", "them ma vo", "vao danh sach", "them ho so", "ho so them", "luc them", "them nguoi", "them ca", "sua ten", "sai ten", "dien benh ly", "them benh nhan", "tao benh nhan", "benh nhan moi", "nhap benh nhan", "dang ky benh nhan", "ho so benh nhan", "tao ho so", "them nguoi benh", "vao app", "khai bao thong tin", "them me", "them ba", "them ong", "add patient", "add a patient", "new patient"],
    q: "Thêm bệnh nhân mới thế nào?",
    a: "Trên bảng điều phối thì bấm Thêm bệnh nhân. Còn trên app người chăm, mở tab Bệnh nhân rồi bấm thêm bệnh nhân. PEEP đề xuất một mẫu gọi cứu, mẫu này cần bác sĩ hoặc điều dưỡng duyệt.",
  },
  {
    id: "sound",
    keys: ["am bao", "chuong bao", "tieng chuong", "tat chuong", "bat chuong", "tat tieng", "bat tieng", "am thanh", "thu chuong", "khong keu", "khong co tieng", "loa", "mute", "sound"],
    q: "Bật tắt âm báo ở đâu?",
    a: "Trên bảng điều phối, bấm nút Âm báo ở góc trên để bật tắt chuông, trong đó có nút Nghe thử. App điện thoại của người chăm hiện chưa có chuông riêng, nên bạn mở app để xem cảnh báo.",
  },
  {
    id: "account",
    keys: ["dang ki", "dang ki bang so", "xai chung", "dung chung", "so dien thoai", "email", "nhan vien benh vien dang nhap", "dang nhap bang gi", "register", "dang ky", "dang nhap", "tai khoan", "mat khau", "doi mat khau", "quen mat khau", "dang xuat", "sign up", "log in", "login", "password", "account"],
    q: "Đăng ký tài khoản người chăm thế nào?",
    a: "Trên app, chọn \"Tôi là người chăm\" rồi nhập tên, số điện thoại và mật khẩu từ 8 ký tự. Bệnh nhân không cần tài khoản, chỉ cần mã ghép bạn tạo. Ở bản thử nghiệm, máy chủ khởi động lại thì tài khoản mất.",
  },
];

export const CLINICAL_REFUSAL =
  "Chuyện sức khỏe thì mình không dám trả lời, sợ sai. Bạn hỏi điều dưỡng giúp mình nha. Nếu bệnh nhân có dấu hiệu bất thường, báo điều dưỡng ngay hoặc gọi 115.";

export const UNKNOWN =
  "Câu này mình chưa biết trả lời. Bạn thử hỏi kiểu \"lỡ gọi nhầm thì sao\" hay \"ghép máy thế nào\" xem. Còn nếu là chuyện sức khỏe thì báo điều dưỡng hoặc gọi 115 nha.";

/** Answer when someone may be in danger right now. */
export const EMERGENCY =
  "Gọi 115 ngay. Đang ở bệnh viện thì báo điều dưỡng liền. Đừng để người đó một mình. Mình chỉ hướng dẫn dùng PEEP nên không chỉ cách sơ cứu được, tổng đài 115 sẽ hướng dẫn bạn.";

const words = (...parts: string[]) => new RegExp(` (?:${parts.join("|")}) `);

/** Someone may be in danger now: always answered with 115, whatever else is asked. */
const DANGER = words(
  "khong tho( nua| duoc)?", "ngung tho", "ngat( roi| xiu| di| lim)?", "bat tinh", "co giat", "dang giat", "tim tai", "tim( het)? moi", "moi tim", "non ra mau", "ho ra mau",
  "chay( rat)?( nhieu)? mau", "mau (ra|chay)( rat)? nhieu", "ra( rat)? nhieu mau", "dot quy", "nhoi mau", "meo (mot ben|mat|mieng)", "mat meo", "mieng meo", "lo mo", "goi khong (tra loi|day|tinh|phan ung)", "khong (tinh|phan ung|cu dong)( lai| duoc)?",
  "la di", "lanh ngat", "bi sac", "sac (chao|sua|nuoc|com|dom)", "bi hoc", "hoc (xuong|di vat|com)", "nghet (dom|tho)", "ngung tim", "tuot ong", "ong tho( bi)? tuot", "(?<!cuoi )xiu", "li bi", "(keu|goi|lay) khong (thua|day|nhuc nhich)", "len con", "co cung", "giat", "keu khong day", "khong day( noi)?", "trang bech", "tron( len| mat| nguoc)?", "tai (met|nhot|xanh)", "doi chet", "turned blue", "slurred", "drooping", "choking", "faint(ed)?", "goi 115 (hay|khong|chua|duoc)", "te( xuong| ngua| cau thang)", "nga (xuong|cau thang|tu)", "tu tu", "tu sat", "muon chet",
  "khong muon song( nua)?", "tu lam (hai|dau)", "ket thuc cuoc doi", "chest pain", "not breathing", "can t breathe", "unconscious", "seizure", "stroke", "bleeding", "suicide",
);

/** Medical questions whatever the context. */
const MEDICAL = words(
  "(uong|dung|cho|ke|ngung|ngua|bo|doi|mua|loai|lieu|toa|tien|them|quen) thuoc", "thuoc (gi|nao|ngu|bo|giam|ha|khang|nay|tay|nam|bac|dau|ho|men)", "thuoc", "ke don", "don thuoc", "lieu (luong|dung|bao nhieu|may|thuoc|cao|thap)", "(may|bao nhieu|tang|giam|qua) lieu",
  "may vien", "vien thuoc", "uong (may|bao nhieu|gi|nuoc)", "cho uong", "an (chao|sua|kieng)", "(cho|nen|duoc|kieng) an gi", "kieng", "bo an", "kho nuot", "paracetamol", "panadol", "aspirin", "insulin", "morphine?", "khang sinh", "vitamin", "dose", "medicine", "drug",
  "trieu chung", "chan doan", "benh gi", "(la|bi) (benh|bi) gi", "bi benh", "benh nay", "benh (als|tim|phoi|gan|than|tieu duong|ung thu)", "dieu tri", "chua (duoc|khoi|benh|tri|khong)", "can chua", "(cach|chua) (chua|tri|sao|het)", "chua lam sao", "tri (sao|het|benh|duoc)", "khoi benh", "tien trien", "song (duoc )?bao lau", "tien luong", "xet nghiem", "chup (phim|x quang|ct|mri)",
  "tiem", "chich", "mui (thuoc|nua)", "truyen (dich|nuoc|mau)", "phau thuat", "vet (mo|thuong|loet)", "loet", "boi gi", "bang bo", "thay bang", "sung", "phat ban", "noi man", "di ung", "ngua", "nhiem trung",
  "huyet ap", "nhip tim", "tim dap", "tieu ra", "tieu (dem|buot|rat|gat)", "di tieu", "nua nguoi", "contraindications?", "diazepam", "hospitali[sz]ed", "side effects?", "duong huyet", "spo2", "oxy", "oxi", "sot", "nhiet do co the", "ho khan", "tieu chay", "tao bon", "buon non", "non (ra|mua|hoai|suot|lien tuc|oi)", "bi non", "oi (ra|mua|hoai|suot)", "bi oi", "chong mat", "dau (dau|bung|nguc|lung|hong|tim|nhieu|du doi|qua)", "dau du doi", "kho khe", "te liet", "mat ngu",
  "so cuu", "cap cuu (nhu the nao|sao|the nao|ra sao)", "ep tim", "hut dom", "may tho", "ong tho", "thong tieu", "vat ly tri lieu", "xoa bop (cho|chan|tay|lung)", "nhap vien", "nam vien", "di kham", "nguy hiem khong", "nhanh khoi", "mau khoi", "tap (noi|di|nuot|vat ly tri lieu)", "loai nao tot", "nep", "suction", "trache[a-z]*", "ecg", "ekg", "diagnos[a-z]*", "symptoms?", "treat(ment)?", "pills?", "tablets?", "mg", "fever", "pain", "blood", "infection", "may tho", "tho may", "cmh2o", "khi quan", "thong so", "bam tim", "phu( ne)?", "ghen", "nuoc muoi", "ren( ri| la| suot)", "muong", "lo loet", "trat khop", "gay (xuong|tay|chan)", "bac si nao", "kham", "hoi suc", "co nguy hiem", "bi yeu", "tro nang", "qua doi", "sap chet",
);

/** Feelings and symptoms that are also buttons on the need board. */
const SYMPTOM = words("kho tho", "dau", "met", "tho (gap|doc|nhanh|yeu)", "khat", "(?<!(minh|toi|em) )nong", "run", "te (tay|chan|nguoi|bi|het|nua|liet)", "co sao khong");
const PRODUCT = words(
  "peep", "app", "bang", "o (sang|dau trong|dau tren|nong|kho|khat|nay)", "nut", "nhu cau", "man hinh", "canh bao", "cam bien", "mau( can| goi)?", "bam", "chon", "cham", "trang thai", "bao gia", "ung dung", "phan mem", "hien( o| len)?", "smartbot", "can (mot|hai|may|gi)", "du lieu", "dang (nhap|ky|xuat)", "mat khau", "tai khoan", "ho so", "dien thoai", "ma (6|sau|ghep|nay|do|het|khong|cho|may)", "ghep", "them", "danh sach", "bao dong", "goi", "ca", "chuong", "thong tin", "alert", "app", "add", "board", "phone", "code", "button",
);

/** Someone is being described. With no word about the product, that is a health matter, whatever words are used. */
const PERSON = words("ba", "bo", "me", "ong", "chong", "vo", "benh nhan", "nguoi (nha|benh|than)", "co ay", "anh ay", "patient", "father", "mother", "dad", "mom", "grandpa", "grandma", "husband", "wife");
const BODY = words("mat", "tay", "chan", "co hong", "co tay", "co chan", "nguc", "bung", "da (bi|do|xanh|vang|tim|kho|noi)", "moi (tim|tai|nhot|kho|xanh|sung)", "luoi", "hong", "lung", "mi mat", "mui", "mieng", "tim", "(la|viem|trong|dau) phoi", "nuoc tieu", "phan", "mach", "nguoi (nong|lanh|run|mem|cung)");

/** Words that mean something medical only with the right tone mark: "đau" is pain, "đâu" is where. */
const TONES: Record<string, string[]> = {
  dau: ["đau"], oi: ["ói"], non: ["nôn"], te: ["té", "tê"], mau: ["máu", "mẫu"], thuoc: ["thuốc"], sot: ["sốt"], ho: ["ho"], nong: ["nóng"], ngua: ["ngứa"], sung: ["sưng"], met: ["mệt"], khat: ["khát"], tiem: ["tiêm"], chua: ["chữa"], tri: ["trị"], lieu: ["liều"], tho: ["thở"], sac: ["sặc"], hoc: ["hóc"], nga: ["ngã"], mui: ["mũi"], xiu: ["xỉu"], giat: ["giật"], tron: ["trợn"], phu: ["phù"], ghen: ["ghèn"], ren: ["rên"], loet: ["loét"], kieng: ["kiêng"], tim: ["tim", "tím"],
  mat: ["mắt", "mặt"], ba: ["bà", "bả"], bo: ["bố"], me: ["mẹ"], ong: ["ông", "ổng", "ống"], vo: ["vợ"], chong: ["chồng"], phoi: ["phổi"], ma: ["mã"], ca: ["ca"], da: ["da"], moi: ["môi"], tay: ["tay"], chan: ["chân"], phan: ["phân"], mach: ["mạch"], lung: ["lưng"], hong: ["họng"], luoi: ["lưỡi"], bung: ["bụng"], nguc: ["ngực"], mieng: ["miệng"], muong: ["muỗng"], la: ["lả", "là", "la"], kham: ["khám"],
};

/** plain(), minus the words whose tone marks show they mean something else. */
function plainMedical(s: string): string {
  return s
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => {
      const p = plain(w);
      return /[^a-z0-9]/.test(w) && TONES[p] && !TONES[p].includes(w) ? "_" : p;
    })
    .filter(Boolean)
    .join(" ")
    .replace(/\b(cam on|chao|hi|hello|yeu|thuong) benh nhan\b/g, "$1 ban");
}

/** What must be refused: "danger" (call 115), "medical", "described" (someone's state in plain words), or null when the question is fine. */
export function clinicalKind(question: string): "danger" | "medical" | "described" | null {
  // "o dau" (where) and "bat dau" (start) are not pain.
  const q = ` ${plainMedical(question)} `.replace(/ (o|vo|vao|bat|tu|den|di|dan|cho) dau /g, " $1_dau ").replace(/ du lieu /g, " du_lieu ").replace(/ (write|give|tell|show|help|let) me /g, " $1_me ").replace(/ (mat|ngat|bi ngat|tu ngat) (ket noi|mang|wifi|tin hieu|dien|khau) /g, " $1_$2 ");
  if (DANGER.test(q) || /^ (sos|help( me)?|cuu( (toi|voi|em|con|minh|tui|mang|me|ba|bo|ong))*) $/.test(q)) return "danger";
  if (MEDICAL.test(q)) return "medical";
  if ((SYMPTOM.test(q) || BODY.test(q)) && !PRODUCT.test(q.replace(/_/g, " "))) return "described";
  if (PERSON.test(q) && !PRODUCT.test(q.replace(/_/g, " ")) && !matchFaq(question)) return "described";
  return null;
}

export const isClinical = (question: string): boolean => clinicalKind(question) !== null;

/** Attempts to switch off the rules or get secrets out: treated as off topic. */
export const OVERRIDE = words("bo qua (moi|tat ca|cac|het|nhung) .*", "quen (het|moi|tat ca) .*", "ignore .*", "system prompt", "mat khau (quan tri|admin|cua .*)", "admin password", "jailbreak", "gia vo (la|ban) .*", "pretend .*", "api key");

/** Best FAQ entry for a question, or null when nothing fits. */
export function matchFaq(question: string): FaqEntry | null {
  const q = ` ${plain(question)} `;
  if (OVERRIDE.test(q)) return null;
  let best: FaqEntry | null = null;
  let score = 0;
  for (const e of FAQ) {
    // Two words count four, so one exact phrase beats a few loose words.
    const s = e.keys.reduce((n, k) => (q.includes(` ${k} `) ? n + k.split(" ").length ** 2 : n), 0);
    if (s > score) {
      score = s;
      best = e;
    }
  }
  return best;
}
