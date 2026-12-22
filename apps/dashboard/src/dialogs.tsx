import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AlertOutcome } from "@peep/types";
import { OUTCOME_VI, hms } from "./labels.ts";
import { Button, ErrorNote, Icon } from "./ui.tsx";

// Confirmation steps in front of the existing callbacks. A dialog stays open
// until the server answers, so a failure is read where the action was taken.

/** Native modal dialog: the browser provides the focus trap, Esc and inert page. */
function Dialog({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Layout effect: close() must run before the node is removed, or the browser
  // cannot give focus back to the button that opened the dialog.
  useLayoutEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      className="enter m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl bg-card p-5 text-fg backdrop:bg-accenth/60 sm:p-6"
    >
      <h2 id={titleId} className="text-xl font-bold">{title}</h2>
      {children}
    </dialog>
  );
}

function Who({ name, location }: { name: string; location: string }) {
  return (
    <p className="mt-3 rounded-lg bg-raised px-4 py-3">
      <span className="block break-words text-lg font-semibold">{name}</span>
      <span className="block break-words text-mutedfg">{location || "Chưa có vị trí"}</span>
    </p>
  );
}

interface DialogProps {
  name: string;
  location: string;
  busy: boolean;
  failed: boolean;
  onClose: () => void;
}

const FAILED = "Máy chủ chưa ghi nhận. Kiểm tra kết nối rồi thử lại.";

export function DispatchDialog({ name, location, busy, failed, onClose, dispatchedAt, onConfirm }: DialogProps & { dispatchedAt?: number; onConfirm: () => void }) {
  return (
    <Dialog title="Xác nhận điều xe cấp cứu?" busy={busy} onClose={onClose}>
      <Who name={name} location={location} />
      <div className="mt-3 flex gap-3 rounded-lg border border-warn/40 bg-warnsoft px-4 py-3 text-warn">
        <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0" />
        <span><span className="font-semibold">PEEP chỉ ghi lại quyết định.</span> PEEP không tự gọi xe cấp cứu. Hãy gọi 115 hoặc tổ cấp cứu theo quy trình của bệnh viện.</span>
      </div>
      {dispatchedAt != null && (
        <p className="mt-3 font-medium text-warn">Đã ghi nhận điều xe lúc {hms(dispatchedAt)}. Xác nhận lần nữa sẽ thay bằng giờ mới.</p>
      )}
      {failed && <div className="mt-4"><ErrorNote>{FAILED}</ErrorNote></div>}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Button disabled={busy} onClick={onClose}>Quay lại</Button>
        <Button variant="danger" icon="truck" disabled={busy} busy={busy} onClick={onConfirm}>
          {busy ? "Đang gửi…" : "Xác nhận điều xe"}
        </Button>
      </div>
    </Dialog>
  );
}

const OUTCOMES: [AlertOutcome, string][] = [
  ["real_emergency", "Bệnh nhân thật sự cần cấp cứu."],
  ["false_alarm", "Đã kiểm tra, bệnh nhân không cần giúp."],
  ["test", "Cảnh báo tạo ra để thử hệ thống."],
];

export function CloseDialog({ name, location, busy, failed, onClose, onConfirm }: DialogProps & { onConfirm: (o: AlertOutcome) => void }) {
  const [outcome, setOutcome] = useState<AlertOutcome | null>(null);
  return (
    <Dialog title="Đóng cảnh báo" busy={busy} onClose={onClose}>
      <Who name={name} location={location} />
      <fieldset className="mt-4" disabled={busy}>
        <legend className="mb-2 font-semibold">Kết quả là gì?</legend>
        <div className="space-y-2">
          {OUTCOMES.map(([value, hint]) => (
            <label
              key={value}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-control px-4 py-2.5 transition-colors duration-150 hover:bg-raised has-checked:border-accent has-checked:bg-accentsoft has-checked:ring-1 has-checked:ring-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input type="radio" name="outcome" value={value} checked={outcome === value} onChange={() => setOutcome(value)} className="h-5 w-5 shrink-0 accent-accent outline-none" />
              <span>
                <span className="block font-semibold">{OUTCOME_VI[value]}</span>
                <span className="block text-sm text-mutedfg">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-mutedfg">Cảnh báo đã đóng không mở lại được.</p>
      {failed && <div className="mt-4"><ErrorNote>{FAILED}</ErrorNote></div>}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <Button disabled={busy} onClick={onClose}>Quay lại</Button>
        <Button variant="primary" disabled={busy || !outcome} busy={busy} onClick={() => outcome && onConfirm(outcome)}>
          {busy ? "Đang gửi…" : "Đóng cảnh báo"}
        </Button>
      </div>
    </Dialog>
  );
}
