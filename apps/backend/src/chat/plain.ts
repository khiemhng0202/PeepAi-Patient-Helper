/** Chat shorthand, spelled out before matching (after diacritics are removed). */
const SHORT: Record<string, string> = {
  ko: "khong", k: "khong", kg: "khong", hok: "khong", hong: "khong", hk: "khong", dc: "duoc", dk: "duoc", bn: "benh nhan", bnhan: "benh nhan",
  dt: "dien thoai", sdt: "so dien thoai", j: "gi", z: "vay", lsao: "lam sao", bs: "bac si", dd: "dieu duong", bv: "benh vien", mk: "mat khau", tk: "tai khoan", huyr: "huy",
};

export function plain(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .map((w) => SHORT[w] ?? w)
    .join(" ")
    // "bn" is "bệnh nhân", except right after a greeting or thanks, where it is "bạn".
    .replace(/\b(cam on|chao|hi|hello|yeu|thuong) benh nhan\b/g, "$1 ban")
    .trim();
}
