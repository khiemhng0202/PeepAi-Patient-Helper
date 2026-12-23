import { useEffect, useRef, useState, type RefObject } from "react";
import type { Alert, AlertOutcome, PatientProfile } from "@peep/types";
import { getSignal, type PatientSignal } from "./api.ts";
import { CloseDialog, DispatchDialog } from "./dialogs.tsx";
import { EegSection } from "./EegMonitor.tsx";
import { SignalMonitor } from "./SignalMonitor.tsx";
import { CARE_CATEGORY_VI, CONDITION_VI, needVi, OUTCOME_VI, PATTERN_HOW, PATTERN_VI, elapsed, hms, initials, isDanger, isOpen, isUrgent, isWithPatient, patientLocation, realertText, patternReason } from "./labels.ts";
import { StatusChip, deviceText, type BoardEvent } from "./overview.tsx";
import { Button, Chip, ErrorNote, Icon, PatternGlyph } from "./ui.tsx";

// Side panel. From 1024px it has its own scroll area; below that the page
// scrolls and only the alert actions stick to the bottom edge.
const PANEL = "enter flex flex-col max-lg:min-h-full lg:h-full lg:short:block lg:short:overflow-y-auto";
const BODY = "px-4 py-5 sm:px-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:short:overflow-visible";

/** Below 1024px the panel replaces the list: start at its top, focus its way back. */
function useEnterPanel() {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    // display:none from 1024px up, where focus() does nothing.
    ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
}

export function PatientPanel({
  token,
  alert,
  patient,
  now,
  urgentCount,
  notice,
  onClose,
  onAck,
  onArrive,
  onDispatch,
  onResolve,
}: {
  token: string;
  alert: Alert;
  patient?: PatientProfile;
  now: number;
  urgentCount: number;
  notice: string | null;
  onClose: () => void;
  onAck: () => Promise<void>;
  onArrive: () => Promise<void>;
  onDispatch: () => Promise<void>;
  onResolve: (o: AlertOutcome) => Promise<void>;
}) {
  const open = isOpen(alert);
  const urgent = isUrgent(alert, patient);
  const name = patient?.displayName ?? alert.patientId;
  const location = patientLocation(patient);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"dispatch" | "close" | null>(null);
  const backRef = useEnterPanel();
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Report what the server answered; never show success before it confirms.
  async function run(label: string, fn: () => Promise<void>) {
    setPending(true);
    setFailed(false);
    setDone(null);
    try {
      await fn();
      setDone(label);
      setDialog(null);
      // The button that was used may be gone now, so give focus a stable place.
      requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  function show(which: "dispatch" | "close" | null) {
    setFailed(false);
    setDone(null);
    setDialog(which);
  }

  const acked = alert.acknowledgedAt != null;
  const again = open && alert.realertAt != null;
  const here = isWithPatient(alert);
  const [retry, setRetry] = useState<"ack" | "arrive">("ack");
  const dispatched = alert.dispatchedAt != null;
  const dialogProps = { name, location, busy: pending, failed, onClose: () => show(null) };

  const timeline: { label: string; at?: number }[] = [
    { label: "Nhận tín hiệu HELP", at: alert.createdAt },
    { label: "Gửi tới người chăm / bệnh viện", at: alert.deliveredAt },
    ...(alert.need ? [{ label: `Bệnh nhân báo cần: ${needVi(alert).toLowerCase()}`, at: alert.needAt }] : []),
    { label: "Có người nhận", at: alert.acknowledgedAt },
    ...(alert.realertAt != null ? [{ label: `${realertText(alert)}, đã báo động lại${(alert.realertCount ?? 1) > 1 ? ` (${alert.realertCount} lần)` : ""}`, at: alert.realertAt }] : []),
    ...(alert.renewedAt != null ? [{ label: "Có người nhận lại", at: alert.renewedAt }] : []),
    { label: "Có người tới nơi", at: alert.arrivedAt },
    { label: "Điều xe cấp cứu", at: alert.dispatchedAt },
    alert.status === "cancelled"
      ? { label: "Bệnh nhân hủy (báo giả)", at: alert.resolvedAt }
      : { label: alert.outcome ? `Đã đóng: ${OUTCOME_VI[alert.outcome]}` : "Đóng cảnh báo", at: alert.resolvedAt },
  ];

  return (
    <div className={PANEL}>
      {/* 1. Urgency and identity */}
      <div className="px-4 pb-4 pt-4 sm:px-5">
        <BackButton buttonRef={backRef} urgentCount={urgentCount} onClick={onClose} />
        {notice && <div className="mb-4"><ErrorNote tone="warn">{notice}</ErrorNote></div>}
        {/* The only solid red block on the page while this alert is open. */}
        <div className={urgent ? "rounded-xl bg-danger p-4 text-white" : ""}>
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div className="flex flex-wrap gap-2">
              {urgent && <Chip tone="danger" icon="alert">KHẨN</Chip>}
              <StatusChip alert={alert} />
              {isDanger(alert) && <Chip tone="danger" icon="bell">Cần tới ngay</Chip>}
              {alert.repeatCount > 0 && <Chip>Gọi {alert.repeatCount + 1} lần</Chip>}
            </div>
            <p className="leading-tight">
              <span className={`text-sm ${urgent ? "" : "text-mutedfg"}`}>{open ? "Đã chờ" : "Kéo dài"} </span>
              <span className={"tnum text-2xl font-semibold"}>{elapsed(alert, now)}</span>
            </p>
          </div>
          <h2 ref={titleRef} tabIndex={-1} className="mt-2 break-words text-2xl font-bold outline-none">{name}</h2>
          <p className="mt-1 flex items-start gap-1.5 text-xl font-semibold">
            <Icon name="pin" className="mt-1 h-5 w-5" />
            <span className="min-w-0 break-words">{location || "Chưa có vị trí"}</span>
          </p>
          {alert.need && (
            <p className={`mt-2 rounded-lg px-3 py-2 text-lg font-semibold ${urgent ? "bg-white text-danger" : "bg-accentsoft text-accent"}`}>
              Bệnh nhân báo cần: {needVi(alert)}
            </p>
          )}
          {patient && (
            <p className={`mt-1 break-words ${urgent ? "" : "text-mutedfg"}`}>
              {conditionText(patient)}
              {patient.dependencyLevel === "high" && " · Phụ thuộc cao"}
            </p>
          )}
        </div>
      </div>

      {/* 2. Actions. First in reading order; on narrow screens they stick to the bottom edge. */}
      <div role="group" aria-label="Xử lý cảnh báo" className="border-border bg-card px-4 pb-4 sm:px-5 max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:order-last max-lg:mt-auto max-lg:border-t max-lg:pt-3 max-lg:short:static lg:border-b">
        {failed && !dialog && <div className="mb-3"><ErrorNote>Máy chủ chưa ghi nhận “{retry === "arrive" ? "Đã có người tới" : "Nhận cảnh báo"}”. Kiểm tra kết nối rồi thử lại.</ErrorNote></div>}
        <p role="status" className={done ? "enter mb-3 flex items-center gap-2 font-medium text-ok" : "sr-only"}>
          {done && <><Icon name="check" /> Đã ghi nhận: {done}</>}
          {pending && "Đang gửi…"}
        </p>
        {open ? (
          <>
            {!done && !failed && (
              <p className="tnum mb-3 text-mutedfg max-sm:text-sm">
                {again
                  ? `${realertText(alert)}. Đã báo động lại lúc ${hms(alert.realertAt!)}. Cần một người tới ngay.`
                  : here
                  ? `Có người tới lúc ${hms(alert.arrivedAt!)}. Đóng cảnh báo khi xử lý xong.`
                  : dispatched
                  ? `Đã ghi nhận điều xe lúc ${hms(alert.dispatchedAt!)}. Đóng cảnh báo khi xử lý xong.`
                  : acked
                    ? `Có người nhận lúc ${hms(alert.acknowledgedAt!)}. ${alert.arriveBy ? `Chưa ai báo đã tới thì ${hms(alert.arriveBy)} máy báo động lại.` : "Kiểm tra bệnh nhân rồi quyết định."}`
                    : "Chưa có ai nhận cảnh báo này."}
              </p>
            )}
            {open && !here && (acked || dispatched) && (
              <Button
                variant="primary"
                icon="check"
                className="mb-3 min-h-14 w-full text-lg font-bold"
                disabled={pending}
                busy={pending && !dialog && retry === "arrive"}
                onClick={() => {
                  setRetry("arrive");
                  void run("Đã có người tới", onArrive);
                }}
              >
                Đã có người tới
              </Button>
            )}
            {(!acked || again) && (
              <Button
                variant={dispatched || again ? "outline" : "primary"}
                icon="check"
                className={`mb-3 w-full ${dispatched || again ? "" : "min-h-14 text-lg font-bold"}`}
                disabled={pending}
                busy={pending && !dialog && retry === "ack"}
                onClick={() => {
                  setRetry("ack");
                  void run("Nhận cảnh báo", onAck);
                }}
              >
                {again ? "Tôi nhận ca này" : "Nhận cảnh báo"}
              </Button>
            )}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-3">
              <Button variant={dispatched ? "outline" : acked ? "danger" : "dangerOutline"} className="px-2" disabled={pending} aria-haspopup="dialog" onClick={() => show("dispatch")}>
                Điều xe cấp cứu
              </Button>
              <Button className="px-2" disabled={pending} aria-haspopup="dialog" onClick={() => show("close")}>
                Đóng cảnh báo
              </Button>
            </div>
          </>
        ) : (
          <p className="rounded-lg bg-raised px-4 py-3 font-medium">
            {alert.status === "cancelled" ? "Bệnh nhân đã hủy cảnh báo này." : `Cảnh báo đã đóng${alert.outcome ? `: ${OUTCOME_VI[alert.outcome]}` : ""}.`}
          </p>
        )}
      </div>

      <div className={BODY} tabIndex={0} role="region" aria-label="Thông tin bệnh nhân">
        {/* 3. Contacts, 4. timeline, 5. profile, 6. simulated technical detail */}
        {patient && <Contacts patient={patient} />}
        <section className="mt-6">
          <h3 className="mb-3 text-lg font-semibold">Diễn biến</h3>
          <ol>
            {timeline.map((step, i) => {
              const reached = step.at != null;
              return (
                <li key={i} className="flex gap-3">
                  <span className="flex flex-col items-center" aria-hidden>
                    <span className={`mt-1.5 h-3 w-3 rounded-full border-2 ${reached ? "border-accent bg-accent" : "border-control bg-card"}`} />
                    {i < timeline.length - 1 && <span className={`w-0.5 flex-1 ${reached ? "bg-accent/40" : "bg-border"}`} />}
                  </span>
                  <span className={`flex min-w-0 flex-1 flex-wrap justify-between gap-x-3 pb-4 ${reached ? "font-medium" : "text-mutedfg"}`}>
                    <span>{step.label}</span>
                    <span className="tnum text-mutedfg">{reached ? hms(step.at!) : "Chưa có"}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
        {patient && <Profile patient={patient} />}
        <Technical token={token} patientId={alert.patientId} patient={patient} />
        <EegSection />
        <p className="mt-6 text-sm text-mutedfg">PEEP không thay thế số cấp cứu 115.</p>
      </div>

      {/* Only while open: if the patient cancels or a colleague closes the alert, the dialog goes too. */}
      {open && dialog === "dispatch" && (
        <DispatchDialog {...dialogProps} alert={alert} patient={patient} now={now} dispatchedAt={alert.dispatchedAt} onConfirm={() => void run("Điều xe cấp cứu", onDispatch)} />
      )}
      {open && dialog === "close" && (
        <CloseDialog {...dialogProps} onConfirm={(o) => void run(`Đóng cảnh báo, ${OUTCOME_VI[o].toLowerCase()}`, () => onResolve(o))} />
      )}
    </div>
  );
}

function BackButton({ buttonRef, urgentCount, onClick }: { buttonRef: RefObject<HTMLButtonElement>; urgentCount: number; onClick: () => void }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      className="focus-ring -ml-2 mb-2 inline-flex min-h-12 items-center gap-1.5 rounded-lg px-2 text-base font-semibold text-accent hover:bg-raised lg:hidden"
    >
      <Icon name="back" /> Hàng đợi{urgentCount > 0 && ` · ${urgentCount} khẩn cấp`}
    </button>
  );
}

// Faint floral sprig watermark for the record header (decorative only).
function FloralCorner() {
  return (
    <svg aria-hidden viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"
      className="pointer-events-none absolute -right-3 -top-7 h-44 w-44 text-accent/15">
      <path d="M79 8 C 70 28, 66 52, 73 80" />
      <path d="M73 24 C 59 20, 53 28, 61 36 C 67 32, 73 28, 73 24 Z" />
      <path d="M71 40 C 85 36, 91 44, 83 52 C 77 48, 71 44, 71 40 Z" />
      <path d="M71 56 C 57 54, 51 62, 59 70 C 65 66, 71 60, 71 56 Z" />
      <circle cx="79" cy="10" r="2.6" />
      <ellipse cx="79" cy="4" rx="2.4" ry="4" />
      <ellipse cx="85" cy="10" rx="4" ry="2.4" />
      <ellipse cx="79" cy="16" rx="2.4" ry="4" />
      <ellipse cx="73" cy="10" rx="4" ry="2.4" />
    </svg>
  );
}

/** A patient opened from the list, with no alert to act on. Warm floral-white
 * record surface with the blue accent kept; white section cards sit on the
 * cream so it reads as a lining. */
export function PatientView({ token, patient, issue, urgentCount, onClose }: { token: string; patient: PatientProfile; issue?: BoardEvent; urgentCount: number; onClose: () => void }) {
  const backRef = useEnterPanel();
  const cat = patient.careCategory;
  return (
    <div className={`${PANEL} bg-[#FFFAF0]`}>
      <div className="relative overflow-hidden border-b border-accent/15 bg-gradient-to-b from-accentsoft/70 to-[#FFFAF0] px-4 py-5 sm:px-5">
        <FloralCorner />
        <div className="relative">
          <BackButton buttonRef={backRef} urgentCount={urgentCount} onClick={onClose} />
          <div className="flex items-start gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-accent text-xl font-bold text-white shadow-sm ring-4 ring-[#FFFAF0]">
              {initials(patient.displayName)}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-2xl font-bold leading-tight">{patient.displayName}</h2>
              <p className="mt-1 flex items-start gap-1.5 break-words text-mutedfg">
                <Icon name="pin" className="mt-0.5 h-5 w-5 text-accent" />
                <span className="min-w-0 break-words">{patientLocation(patient)}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {cat && <Chip tone={cat === "rehab" ? "info" : "neutral"} icon="patients">{CARE_CATEGORY_VI[cat]}</Chip>}
                <Chip tone={patient.dependencyLevel === "high" ? "warn" : "neutral"}>
                  {patient.dependencyLevel === "high" ? "Phụ thuộc cao" : "Phụ thuộc thường"}
                </Chip>
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Đóng hồ sơ" className="focus-ring grid h-12 w-12 shrink-0 place-items-center rounded-lg text-mutedfg transition-colors duration-150 hover:bg-black/5 max-lg:hidden">
              <Icon name="close" />
            </button>
          </div>
          {issue && <div className="mt-3"><Chip tone="warn" icon="offline">{`${deviceText(issue)} lúc ${hms(issue.at)}`}</Chip></div>}
        </div>
      </div>
      <div className={`${BODY} bg-[#FFFAF0]`} tabIndex={0} role="region" aria-label="Thông tin bệnh nhân">
        <Contacts patient={patient} />
        <Profile patient={patient} />
        <Technical token={token} patientId={patient.id} patient={patient} />
        <EegSection />
      </div>
    </div>
  );
}

const conditionText = (p: PatientProfile) => p.conditions.map((c) => CONDITION_VI[c] ?? c).join(", ") || "Chưa ghi bệnh lý";

function Contacts({ patient }: { patient: PatientProfile }) {
  const box = "flex min-h-12 flex-wrap items-center gap-x-3 rounded-lg border px-4 py-2";
  return (
    <section>
      <h3 className="mb-2 text-lg font-semibold">Liên hệ khẩn</h3>
      {patient.emergencyContacts.length === 0 && <p className="text-mutedfg">Hồ sơ chưa có liên hệ khẩn.</p>}
      <ul className="space-y-2">
        {patient.emergencyContacts.map((c, i) => (
          <li key={i}>
            {/* Seed data masks numbers ("090xxxxxxx"); only offer a call that can work. */}
            {/^[+\d\s().-]+$/.test(c.phone) ? (
              <a href={`tel:${c.phone}`} className={`focus-ring border-control transition-colors duration-150 hover:bg-raised ${box}`}>
                <Icon name="phone" className="h-5 w-5 text-accent" />
                <span className="min-w-0 flex-1 basis-32 break-words font-medium">{c.name}</span>
                <span className="tnum ml-auto font-semibold text-accent">{c.phone}</span>
              </a>
            ) : (
              <div className={`border-border ${box}`}>
                <span className="min-w-0 break-words font-medium">{c.name}</span>
                <span className="tnum ml-auto font-semibold">{c.phone}</span>
                <span className="basis-full text-sm text-mutedfg">Số mẫu đã che, chưa gọi được.</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Profile({ patient }: { patient: PatientProfile }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-lg font-semibold">Hồ sơ bệnh nhân</h3>
      <dl className="divide-y divide-border rounded-xl border border-border">
        <Fact label="Bệnh lý" value={conditionText(patient)} />
        <Fact label="Mức phụ thuộc" value={patient.dependencyLevel === "high" ? "Cao" : "Thường"} />
        <Fact label="Kiểm soát hàm" value={patient.jawControl === "low" ? "Thấp" : "Bình thường"} />
        <Fact label="Cử động hàm không chủ ý" value={patient.involuntaryJawActivity ? "Có" : "Không"} />
      </dl>
      <p className="mt-3 flex gap-2">
        <Icon name="route" className="mt-0.5 h-5 w-5 text-accent" />
        {patient.dependencyLevel === "high"
          ? "Khi gọi cứu, bệnh viện và người chăm được báo cùng lúc."
          : "Khi gọi cứu, người chăm được báo trước. Nếu chưa ai nhận, cảnh báo chuyển lên bệnh viện."}
      </p>
    </section>
  );
}

/** Pattern and generated trace. Set apart and labelled so it cannot pass for a recording of this alert. */
function Technical({ token, patientId, patient }: { token: string; patientId: string; patient?: PatientProfile }) {
  const [signal, setSignal] = useState<PatientSignal | null>(null);
  const [signalFailed, setSignalFailed] = useState(false);
  const reason = patient ? patternReason(patient) : null;

  useEffect(() => {
    let live = true;
    setSignal(null);
    setSignalFailed(false);
    getSignal(token, patientId)
      .then((s) => live && setSignal(s))
      .catch(() => live && setSignalFailed(true));
    return () => { live = false; };
  }, [token, patientId]);

  return (
    <section className="mt-6 rounded-xl border border-dashed border-control bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Chi tiết kỹ thuật</h3>
        <Chip tone="brand">Mô phỏng</Chip>
      </div>
      <p className="mt-1">Tín hiệu bên dưới do máy tạo để minh họa mẫu cắn. Đây không phải bản ghi của cảnh báo thật.</p>

      {patient && (
        <>
          <div className="mt-4 rounded-xl border border-border bg-card">
            <PatternRow label="Mẫu gọi cứu" id={patient.helpPatternId} />
            <PatternRow label="Mẫu hủy" id={patient.cancelPatternId} />
          </div>
          {reason && <p className="mt-3 text-mutedfg"><span className="font-semibold text-fg">VNPT AI (mô phỏng):</span> {reason}</p>}
        </>
      )}

      <h4 className="mb-2 mt-5 font-semibold">Tín hiệu cảm biến hàm mô phỏng</h4>
      <div className="rounded-xl border border-border bg-bg p-3">
        {signal ? (
          <>
            <SignalMonitor signal={signal} />
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mutedfg">
              <span className="flex items-center gap-1.5"><span className="grid h-4 w-4 place-items-center rounded-full bg-accent text-[10px] font-bold text-white" aria-hidden>1</span>Cắn tạo HELP</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-mutedfg" aria-hidden />Sự kiện khác</span>
              <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-accent" aria-hidden />Ngưỡng cắn</span>
            </div>
            <p className="mt-2 text-mutedfg">
              {signal.help.matched ? `Đoạn mô phỏng khớp mẫu ${PATTERN_VI[signal.helpPatternId] ?? signal.helpPatternId}.` : "Đoạn mô phỏng không khớp mẫu gọi cứu."}
            </p>
          </>
        ) : (
          <p className="grid h-40 place-items-center text-center text-mutedfg" role="status">
            {signalFailed ? "Không tải được tín hiệu mô phỏng. Vẫn xử lý cảnh báo như bình thường." : "Đang tải tín hiệu mô phỏng…"}
          </p>
        )}
      </div>
    </section>
  );
}

function PatternRow({ label, id }: { label: string; id: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3 last:border-b-0">
      <PatternGlyph id={id} />
      <div className="min-w-0 flex-1 basis-36">
        <p className="text-sm text-mutedfg">{label}</p>
        <p className="font-semibold">{PATTERN_VI[id] ?? id}</p>
        {PATTERN_HOW[id] && <p className="text-sm text-mutedfg">{PATTERN_HOW[id]}</p>}
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 px-4 py-2.5">
      <dt className="text-mutedfg">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
