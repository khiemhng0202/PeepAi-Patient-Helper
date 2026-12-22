import { useState, type FormEvent } from "react";
import type { CareCategory, DependencyLevel, LocationType } from "@peep/types";
import { createPatient } from "./api.ts";
import { CARE_CATEGORY_VI } from "./labels.ts";
import { Button, Icon } from "./ui.tsx";

const field = "mt-1 w-full rounded-xl border border-border bg-raised px-3 py-2 text-fg outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40";
const labelCls = "block text-sm text-mutedfg";

// Add a patient to the roster. VNPT AI picks the HELP pattern on the backend
// from the profile, so this form only collects the profile.
export function AddPatient({ token, onCreated }: { token: string; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [name, setName] = useState("");
  const [careCategory, setCareCategory] = useState<CareCategory>("rehab");
  const [dependencyLevel, setDependencyLevel] = useState<DependencyLevel>("standard");
  const [locationType, setLocationType] = useState<LocationType>("ward");
  const [ward, setWard] = useState("");
  const [room, setRoom] = useState("");
  const [address, setAddress] = useState("");
  const [conditions, setConditions] = useState("");
  const [involuntary, setInvoluntary] = useState(false);

  function reset() {
    setName("");
    setCareCategory("rehab");
    setDependencyLevel("standard");
    setLocationType("ward");
    setWard("");
    setRoom("");
    setAddress("");
    setConditions("");
    setInvoluntary(false);
    setError("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Nhập tên bệnh nhân.");
    setBusy(true);
    setError("");
    try {
      await createPatient(token, {
        displayName: name.trim(),
        careCategory,
        dependencyLevel,
        locationType,
        involuntaryJawActivity: involuntary,
        jawControl: "normal",
        fatigue: "normal",
        conditions: conditions.split(",").map((c) => c.trim()).filter(Boolean),
        location: locationType === "ward" ? { ward: ward.trim(), room: room.trim() } : { address: address.trim() },
      });
      reset();
      setOpen(false);
      onCreated();
    } catch {
      setError("Chưa thêm được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button icon="patients" onClick={() => setOpen(true)} className="mb-3">Thêm bệnh nhân</Button>
    );
  }

  return (
    <form onSubmit={submit} className="enter mb-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Thêm bệnh nhân</h3>
        <button type="button" onClick={() => setOpen(false)} className="focus-ring rounded-lg p-1 text-mutedfg" aria-label="Đóng">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className={`${labelCls} sm:col-span-2`}>
          Họ và tên
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nguyễn Văn X" />
        </label>

        <label className={labelCls}>
          Nhóm chăm sóc
          <select className={field} value={careCategory} onChange={(e) => setCareCategory(e.target.value as CareCategory)}>
            <option value="rehab">{CARE_CATEGORY_VI.rehab}</option>
            <option value="coma_disability">{CARE_CATEGORY_VI.coma_disability}</option>
          </select>
        </label>

        <label className={labelCls}>
          Mức phụ thuộc
          <select className={field} value={dependencyLevel} onChange={(e) => setDependencyLevel(e.target.value as DependencyLevel)}>
            <option value="standard">Thường</option>
            <option value="high">Cao (báo bệnh viện ngay)</option>
          </select>
        </label>

        <label className={labelCls}>
          Nơi ở
          <select className={field} value={locationType} onChange={(e) => setLocationType(e.target.value as LocationType)}>
            <option value="ward">Trong viện</option>
            <option value="home">Tại nhà</option>
          </select>
        </label>

        {locationType === "ward" ? (
          <div className="grid grid-cols-2 gap-3">
            <label className={labelCls}>
              Khoa
              <input className={field} value={ward} onChange={(e) => setWard(e.target.value)} placeholder="3" />
            </label>
            <label className={labelCls}>
              Phòng
              <input className={field} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="204" />
            </label>
          </div>
        ) : (
          <label className={labelCls}>
            Địa chỉ
            <input className={field} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Quận 1, TP.HCM" />
          </label>
        )}

        <label className={`${labelCls} sm:col-span-2`}>
          Bệnh lý (cách nhau bởi dấu phẩy)
          <input className={field} value={conditions} onChange={(e) => setConditions(e.target.value)} placeholder="đột quỵ, sau phẫu thuật" />
        </label>

        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={involuntary} onChange={(e) => setInvoluntary(e.target.checked)} className="h-4 w-4" />
          Có cử động hàm không chủ ý (nghiến răng, co giật) — VNPT AI sẽ chọn mẫu cắn–dừng–cắn
        </label>
      </div>

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <div className="mt-4 flex gap-2">
        <Button type="submit" busy={busy} icon="check">Thêm</Button>
        <Button type="button" onClick={() => setOpen(false)}>Hủy</Button>
      </div>
    </form>
  );
}
