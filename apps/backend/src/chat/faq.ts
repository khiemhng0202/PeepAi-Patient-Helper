// What "Hỏi PEEP" can answer without any model: how to use PEEP. Every answer
// here is about the product, never about the patient's health.

export interface FaqEntry {
  id: string;
  /** Words that point to this entry, written without diacritics. */
  keys: string[];
  q: string;
  a: string;
}

export const FAQ: FaqEntry[] = [
  {
    id: "what",
    keys: ["peep", "la gi", "hoat dong", "gioi thieu", "dung de"],
    q: "PEEP là gì?",
    a: "PEEP là bản thử nghiệm giúp người không nói được, không dùng tay được gọi người đến giúp bằng một kiểu cắn riêng. Cảm biến (đang mô phỏng) nhận ra kiểu cắn và báo cho người chăm và bệnh viện. PEEP không phải thiết bị y tế và không thay số cấp cứu 115.",
  },
  {
    id: "status",
    keys: ["trang thai", "moi", "da nhan", "dieu xe", "da xu ly", "nghia la"],
    q: "Các trạng thái cảnh báo nghĩa là gì?",
    a: "Mới: chưa ai nhận. Đã nhận: có người đang xử lý. Đã điều xe: nhân viên đã gọi xe cấp cứu. Đã xử lý: ca đã đóng, kèm kết quả (cấp cứu thật, báo giả hoặc thử nghiệm). Hủy (báo giả): bệnh nhân tự hủy trong vài giây đầu.",
  },
  {
    id: "cancel",
    keys: ["huy", "bam nham", "nham", "rut lai", "cancel"],
    q: "Lỡ gọi nhầm thì sao?",
    a: "Ngay sau khi gọi có vài giây để hủy. Bệnh nhân làm mẫu hủy (nghiến giữ lâu) hoặc bấm nút Hủy trên app. Hủy trong thời gian đó thì cảnh báo thành báo giả. Hết thời gian thì cuộc gọi luôn được giữ, để không bỏ sót ca thật.",
  },
  {
    id: "false",
    keys: ["bao gia", "false alarm", "gia"],
    q: "Báo giả là gì?",
    a: "Là cuộc gọi không phải vì cần giúp, ví dụ do nhai, nói hay nghiến răng khi ngủ. PEEP đếm số lần báo giả để bác sĩ xem lại mẫu gọi. PEEP không tự đổi mẫu.",
  },
  {
    id: "escalate",
    keys: ["leo thang", "khong ai nhan", "chuyen len", "benh vien", "escalat"],
    q: "Nếu không ai nhận thì sao?",
    a: "Bệnh nhân phụ thuộc cao được báo cho cả người chăm và bệnh viện ngay. Các bệnh nhân khác báo người chăm trước; nếu không ai nhận trong thời gian quy định, cảnh báo tự chuyển lên bệnh viện. Bảng điều phối nhắc lại mỗi phút khi ca khẩn chưa có người nhận.",
  },
  {
    id: "ack",
    keys: ["toi dang den", "nhan canh bao", "xac nhan", "acknowledge"],
    q: "Bấm \"Tôi đang đến\" để làm gì?",
    a: "Để mọi người biết đã có người lo ca này, và bệnh nhân thấy \"Đã có người nhận, đang đến\" trên màn hình. Người bấm đầu tiên được ghi lại. Ca đã đóng thì bấm cũng không mở lại.",
  },
  {
    id: "need",
    keys: ["nhu cau", "can gi", "bang", "o sang", "chon"],
    q: "Bảng \"Bạn cần gì?\" dùng thế nào?",
    a: "Sau khi gọi, 8 ô nhu cầu sáng lần lượt. Bệnh nhân cắn một lần khi ô cần sáng; người bên cạnh có thể chạm thay. Nhu cầu hiện ngay trên app người chăm và bảng điều phối. Chọn lại được nếu nhầm.",
  },
  {
    id: "pattern",
    keys: ["mau goi", "can hai lan", "can dung can", "kieu can", "mau cuu"],
    q: "Mẫu gọi cứu được chọn thế nào?",
    a: "VNPT AI (đang mô phỏng) thử các mẫu trên tín hiệu của từng bệnh nhân và đề xuất mẫu ít báo giả nhất, ví dụ \"cắn – dừng – cắn\" cho người hay nghiến răng. Bác sĩ hoặc điều dưỡng duyệt mẫu trước khi dùng.",
  },
  {
    id: "device",
    keys: ["mat ket noi", "pin", "thiet bi", "cam bien", "offline"],
    q: "Cảm biến mất kết nối hoặc yếu pin thì sao?",
    a: "PEEP báo cho người chăm khi cảm biến mất kết nối hoặc pin yếu, và bảng điều phối ghi rõ khi dữ liệu đang cũ. Trong lúc đó hãy kiểm tra bệnh nhân trực tiếp.",
  },
  {
    id: "handover",
    keys: ["ban giao", "tong ket", "ca truc", "bao cao"],
    q: "Bản bàn giao ca lấy từ đâu?",
    a: "Từ các cảnh báo trên bảng điều phối: đếm số cuộc gọi, thời gian đến lúc có người nhận, số báo giả và nhu cầu bệnh nhân đã báo. Không dùng AI tạo sinh. Người trực kiểm tra lại trước khi bàn giao.",
  },
  {
    id: "privacy",
    keys: ["du lieu", "rieng tu", "bao mat", "thong tin"],
    q: "Dữ liệu được dùng thế nào?",
    a: "Bản thử nghiệm chỉ dùng dữ liệu mô phỏng. Bản thật cần sự đồng ý của bệnh nhân hoặc người nhà, theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025.",
  },
  {
    id: "pair",
    keys: ["ghep", "ma 6 so", "ma sau so", "ghep may", "ma ghep", "ket noi dien thoai", "het han"],
    q: "Ghép điện thoại bệnh nhân thế nào?",
    a: "Trên app người chăm, mở tab Bệnh nhân, chọn bệnh nhân rồi bấm tạo mã ghép. Trên điện thoại bệnh nhân, chọn \"Tôi là bệnh nhân\" và nhập mã 6 số. Mã dùng một lần và hết hạn sau 10 phút; tạo mã mới thì mã cũ mất hiệu lực.",
  },
  {
    id: "addpatient",
    keys: ["them benh nhan", "tao benh nhan", "benh nhan moi", "nhap benh nhan"],
    q: "Thêm bệnh nhân mới thế nào?",
    a: "Trên bảng điều phối, bấm Thêm bệnh nhân. Trên app người chăm, mở tab Bệnh nhân rồi bấm thêm bệnh nhân. PEEP đề xuất một mẫu gọi cứu, và mẫu này cần bác sĩ hoặc điều dưỡng duyệt.",
  },
  {
    id: "account",
    keys: ["dang ky", "dang nhap", "tai khoan", "mat khau", "dang xuat"],
    q: "Đăng ký tài khoản người chăm thế nào?",
    a: "Trên app, chọn \"Tôi là người chăm\" rồi tạo tài khoản bằng tên, số điện thoại và mật khẩu từ 8 ký tự. Bệnh nhân không cần tài khoản, chỉ cần mã ghép do người chăm tạo. Trong bản thử nghiệm, tài khoản mất khi máy chủ khởi động lại.",
  },
];

export const CLINICAL_REFUSAL =
  "Mình chỉ trả lời về cách dùng PEEP, không tư vấn sức khỏe. Nếu bệnh nhân có dấu hiệu bất thường, hãy báo ngay điều dưỡng hoặc gọi cấp cứu 115.";

export const UNKNOWN =
  "Mình chưa có câu trả lời cho câu này. Bạn thử hỏi về: trạng thái cảnh báo, cách hủy, báo giả, leo thang, bảng nhu cầu, ghép máy, thêm bệnh nhân hoặc bàn giao ca.";

/** Words that make a question clinical. Checked before any model is called. */
const CLINICAL = [
  "thuoc", "lieu", "uong bao nhieu", "trieu chung", "chan doan", "benh gi", "dieu tri",
  "dau nguc", "kho tho", "sot", "huyet ap", "co giat", "ngat", "tiem", "khang sinh",
  "dot quy", "nhoi mau", "nen lam gi khi", "cap cuu nhu the nao", "so cuu",
];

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

export function isClinical(question: string): boolean {
  const q = ` ${plain(question)} `;
  return CLINICAL.some((k) => q.includes(` ${k} `) || q.includes(` ${k}`));
}

/** Best FAQ entry for a question, or null when nothing fits. */
export function matchFaq(question: string): FaqEntry | null {
  const q = ` ${plain(question)} `;
  let best: FaqEntry | null = null;
  let score = 0;
  for (const e of FAQ) {
    const s = e.keys.reduce((n, k) => (q.includes(` ${k}`) ? n + k.split(" ").length : n), 0);
    if (s > score) {
      score = s;
      best = e;
    }
  }
  return best;
}
