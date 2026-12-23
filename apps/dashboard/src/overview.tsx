import type { ReactNode } from "react";
import type { Alert, CareCategory, PatientProfile } from "@peep/types";
import { CARE_CATEGORY_VI, CONDITION_VI, needVi, OUTCOME_VI, PATTERN_VI, STATUS_VI, elapsed, hms, initials, isDanger, isOpen, isUrgent, isWithPatient, patientLocation, realertText } from "./labels.ts";
import { Avatar, Button, Chip, Icon, PatternGlyph, type IconName, type Tone } from "./ui.tsx";
import { ChatBox, type Ask } from "./ChatBox.tsx";

// Overview parts of the board: the status band, the patient list and the
// activity column. They only present data the board already receives.

/** The part of the backend's socket event (ports.ts, AlertEvent) shown here. */
export interface BoardEvent {
  type: string;
  at: number;
  patientId: string;
  health?: { connected: boolean; batteryPct: number | null };
  alert?: Alert;
}

/**
 * What the board can honestly claim right now. "live" is the only state in which
 * an empty queue means that nobody is calling.
 */
export type DataState = "loading" | "live" | "connecting" | "offline" | "error" | "expired";

const DATA_CHIP: Record<DataState, [Tone, IconName | undefined, string]> = {
  loading: ["neutral", undefined, "Đang tải…"],
  connecting: ["neutral", undefined, "Đang kết nối…"],
  live: ["ok", "check", "Trực tuyến"],
  offline: ["warn", "offline", "Mất kết nối"],
  error: ["danger", "alert", "Lỗi tải dữ liệu"],
  expired: ["danger", "alert", "Hết phiên"],
};

export function DataChip({ state }: { state: DataState }) {
  const [tone, icon, text] = DATA_CHIP[state];
  return <span role="status"><Chip tone={tone} icon={icon}>{text}</Chip></span>;
}

/**
 * Alerts that were open on this screen and that the server no longer returns.
 * The backend never deletes an alert, so this means it lost its data (for
 * example a restart), not that somebody handled the call.
 */
export function LostNotice({ alerts, patients, onDismiss }: { alerts: Alert[]; patients: Record<string, PatientProfile>; onDismiss: () => void }) {
  return (
    <section role="alert" className="enter rounded-xl border border-warn/50 bg-warnsoft p-4 sm:p-5">
      <h2 className="flex gap-2 text-lg font-semibold text-warn">
        <Icon name="alert" className="mt-1 h-5 w-5" />
        Máy chủ không còn {alerts.length} cảnh báo đã hiện trước đó
      </h2>
      <p className="mt-1">Có thể máy chủ vừa khởi động lại. Chưa rõ các cảnh báo này đã được xử lý hay chưa, hãy kiểm tra trực tiếp từng người.</p>
      <ul className="mt-3 divide-y divide-warn/20 border-y border-warn/20">
        {alerts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <span className="min-w-0 break-words">
              <span className="font-semibold">{patients[a.patientId]?.displayName ?? a.patientId}</span>, {patientLocation(patients[a.patientId])}
            </span>
            <span className="tnum text-sm">Gọi lúc {hms(a.createdAt)}, trạng thái cuối: {STATUS_VI[a.status].toLowerCase()}</span>
          </li>
        ))}
      </ul>
      <Button className="mt-4" onClick={onDismiss}>Đã kiểm tra, ẩn thông báo</Button>
    </section>
  );
}

// One solid red area at a time: once the urgent alert is open in the panel, its
// header carries the red and the band steps back to an outline.
const BANDS = {
  calm: "border-accent bg-accent text-white",
  urgent: "border-danger bg-danger text-white",
  urgentOpen: "border-danger bg-dangersoft text-danger",
  unknown: "border-unknown bg-unknown text-white",
};

export function StatusBand({
  tone,
  title,
  detail,
  action,
  counts,
}: {
  tone: keyof typeof BANDS;
  title: string;
  detail: string;
  action?: ReactNode;
  counts: { label: string; value: number | null }[];
}) {
  return (
    <section
      aria-label="Tình hình hiện tại"
      className={`rounded-xl border transition-colors duration-200 ${BANDS[tone]}`}
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5 p-5 sm:p-7">
        <div className="min-w-0 flex-1 basis-80">
          <h2 className="text-2xl font-bold sm:text-3xl">{title}</h2>
          <p className="tnum mt-1.5 text-base">{detail}</p>
          {action && <div className="mt-4">{action}</div>}
        </div>
        <dl className="flex flex-wrap gap-x-7 gap-y-3 sm:gap-x-9">
          {counts.map((c) => (
            <div key={c.label} className="flex flex-col-reverse">
              <dt className="text-sm">{c.label}</dt>
              <dd className="tnum text-4xl font-semibold leading-tight">{c.value ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function StatusChip({ alert }: { alert: Alert }) {
  const label = STATUS_VI[alert.status];
  if (isOpen(alert) && alert.realertAt != null) return <Chip tone="danger" icon="bell">{realertText(alert)}</Chip>;
  if (isWithPatient(alert)) return <Chip tone="ok" icon="check">Đã có người tới</Chip>;
  if (alert.status === "acknowledged") return <Chip tone="info" icon="check">{label}</Chip>;
  if (alert.status === "dispatched") return <Chip tone="info" icon="truck">{label}</Chip>;
  if (alert.status === "resolved") return <Chip tone="ok" icon="check">{label}</Chip>;
  if (alert.status === "cancelled") return <Chip icon="close">{label}</Chip>;
  return <Chip tone="warn" icon="clock">{label}</Chip>;
}

export function AlertRow({
  alert,
  patient,
  now,
  selected,
  onSelect,
}: {
  alert: Alert;
  patient?: PatientProfile;
  now: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const urgent = isUrgent(alert, patient);
  const open = isOpen(alert);
  // Selection is a thicker outline in the row's own colour, so an urgent row stays red.
  const surface = urgent
    ? `bg-dangersoft ${selected ? "border-danger ring-2 ring-danger" : "border-danger/40 hover:border-danger"}`
    : selected
      ? "border-accent bg-accentsoft ring-2 ring-accent"
      : "border-border bg-card hover:border-control";
  const name = patient?.displayName ?? alert.patientId;

  return (
    <li className="enter">
      <button
        id={`alert-${alert.id}`}
        type="button"
        onClick={onSelect}
        aria-current={selected || undefined}
        className={`focus-ring relative flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-4 text-left transition duration-150 ${surface}`}
      >
        <span className="@max-md:hidden"><Avatar text={initials(name)} urgent={urgent} /></span>
        <span className="min-w-0 flex-1 basis-32">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="break-words text-lg font-semibold">{name}</span>
            {urgent && <Chip tone="danger" icon="alert" solid>KHẨN</Chip>}
            {isDanger(alert) && <Chip tone="danger" icon="bell">Cần tới ngay</Chip>}
            {alert.repeatCount > 0 && <Chip>Gọi {alert.repeatCount + 1} lần</Chip>}
            {alert.need && <Chip tone="brand">Cần: {needVi(alert)}</Chip>}
          </span>
          <span className="mt-1 block break-words text-base text-mutedfg">
            {patientLocation(patient)} · {PATTERN_VI[patient?.helpPatternId ?? ""] ?? "HELP"}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="sr-only">{open ? "Đã chờ" : "Kéo dài"}</span>
          <span className={`tnum text-2xl font-semibold leading-none ${open ? "" : "text-mutedfg"}`}>{elapsed(alert, now)}</span>
          <StatusChip alert={alert} />
        </span>
        <Icon name="chevron" className="h-5 w-5 text-mutedfg max-sm:hidden" />
      </button>
    </li>
  );
}

// Patients are shown in two care groups: rehab vs coma/disability.
const CARE_ORDER: (CareCategory | "other")[] = ["rehab", "coma_disability", "other"];

export function PatientList({
  patients,
  alerts,
  deviceIssues,
  selected,
  onSelect,
}: {
  patients: PatientProfile[];
  alerts: Alert[];
  deviceIssues: Record<string, BoardEvent>;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const groups = new Map<CareCategory | "other", PatientProfile[]>();
  for (const p of patients) {
    const key = p.careCategory ?? "other";
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }

  return (
    <div className="space-y-6">
      {CARE_ORDER.filter((k) => (groups.get(k)?.length ?? 0) > 0).map((k) => {
        const list = groups.get(k)!;
        return (
          <div key={k}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-mutedfg">
              {k === "other" ? "Chưa phân loại" : CARE_CATEGORY_VI[k]}
              <span className="tnum rounded-full bg-raised px-2 py-0.5 text-xs">{list.length}</span>
            </h3>
            <ul className="@container divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {list.map((p) => (
                <PatientRow
                  key={p.id}
                  patient={p}
                  calling={alerts.some((a) => a.patientId === p.id && isOpen(a))}
                  issue={deviceIssues[p.id]}
                  selected={selected === p.id}
                  onSelect={() => onSelect(p.id)}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function PatientRow({
  patient: p,
  calling,
  issue,
  selected,
  onSelect,
}: {
  patient: PatientProfile;
  calling: boolean;
  issue?: BoardEvent;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        id={`patient-${p.id}`}
        type="button"
        onClick={onSelect}
        aria-current={selected || undefined}
        className={`focus-ring-inset grid w-full grid-cols-1 @md:grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 px-4 py-4 text-left transition-colors duration-150 sm:px-5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_170px] ${
          selected ? "bg-accentsoft" : "hover:bg-raised"
        }`}
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="@max-2xs:hidden"><Avatar text={initials(p.displayName)} urgent={calling} /></span>
          <span className="min-w-0">
            <span className="block break-words text-base font-semibold">{p.displayName}</span>
            <span className="block break-words text-sm text-mutedfg">{patientLocation(p)}</span>
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-3 @max-2xs:flex-wrap @max-2xl:order-last @max-md:order-none @md:@max-2xl:col-span-2 @2xs:@max-2xl:pl-[60px]">
          <PatternGlyph id={p.helpPatternId} />
          <span className="min-w-0">
            <span className="block text-base font-medium">{PATTERN_VI[p.helpPatternId] ?? p.helpPatternId}</span>
            <span className="block break-words text-sm text-mutedfg">{p.conditions.map((c) => CONDITION_VI[c] ?? c).join(", ")}</span>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2 @2xs:@max-md:pl-[60px] @max-md:empty:hidden @md:justify-end">
          {calling && <Chip tone="danger" icon="alert">Có cảnh báo</Chip>}
          {issue && <Chip tone="warn" icon="offline">{deviceText(issue)}</Chip>}
          {!calling && !issue && p.dependencyLevel === "high" && <Chip>Phụ thuộc cao</Chip>}
          <Icon name="chevron" className="h-5 w-5 text-mutedfg @max-md:hidden" />
        </span>
      </button>
    </li>
  );
}

export function deviceText(e: BoardEvent): string {
  return e.health?.connected ? "Pin cảm biến yếu" : "Mất cảm biến";
}

interface Entry {
  key: string;
  at: number;
  icon: IconName;
  tone: string;
  text: string;
  patientId: string;
}

/** Alert timestamps from the server, plus the events only the socket carries. */
function entriesOf(alerts: Alert[], events: BoardEvent[]): Entry[] {
  const out: Entry[] = [];
  for (const a of alerts) {
    const add = (at: number | undefined, icon: IconName, tone: string, text: string) => {
      if (at != null) out.push({ key: `${a.id}-${text}`, at, icon, tone, text, patientId: a.patientId });
    };
    add(a.createdAt, "alert", "bg-dangersoft text-danger", "Gọi cứu");
    if (a.need) add(a.needAt, "bell", "bg-accentsoft text-accent", `Báo cần: ${needVi(a).toLowerCase()}`);
    add(a.acknowledgedAt, "check", "bg-infosoft text-info", "Đã có người nhận");
    add(a.realertAt, "bell", "bg-dangersoft text-danger", `${realertText(a)}, đã báo động lại`);
    add(a.arrivedAt, "check", "bg-oksoft text-ok", "Đã có người tới");
    add(a.dispatchedAt, "truck", "bg-infosoft text-info", "Đã điều xe cấp cứu");
    if (a.status === "cancelled") add(a.resolvedAt, "close", "bg-raised text-mutedfg", "Bệnh nhân hủy, báo giả");
    else if (a.outcome) add(a.resolvedAt, "check", "bg-oksoft text-ok", `Đã đóng: ${OUTCOME_VI[a.outcome]}`);
  }
  events.forEach((e, i) => {
    if (e.type === "alert_escalated") out.push({ key: `e${i}`, at: e.at, icon: "alert", tone: "bg-warnsoft text-warn", text: "Chưa ai nhận, chuyển lên bệnh viện", patientId: e.patientId });
    if (e.type === "device_offline") out.push({ key: `e${i}`, at: e.at, icon: "offline", tone: "bg-warnsoft text-warn", text: deviceText(e), patientId: e.patientId });
  });
  return out.sort((x, y) => y.at - x.at).slice(0, 12);
}

const STEPS = [
  ["Nhận cảnh báo", "Để người khác biết đã có người xử lý."],
  ["Tới nơi thì bấm “Đã có người tới”", "Chưa bấm, máy báo động lại sau vài phút."],
  ["Điều xe nếu cần", "Nhân viên quyết định, PEEP không tự gọi xe."],
  ["Đóng với kết quả", "Cấp cứu thật, báo giả hoặc thử nghiệm."],
];

export function ActivityPanel({ alerts, events, patients, chat }: { chat: Ask; alerts: Alert[]; events: BoardEvent[]; patients: Record<string, PatientProfile> }) {
  const entries = entriesOf(alerts, events);
  return (
    <div className="h-full overflow-y-auto p-6" tabIndex={0} role="region" aria-label="Hoạt động và quy trình">
      <ChatBox id="ask" chat={chat} />
      <h2 className="mt-8 text-xl font-semibold">Hoạt động gần đây</h2>
      {entries.length > 0 ? (
        <ol className="mt-4">
          {entries.map((e) => (
            <li key={e.key} className="enter flex gap-3 border-b border-border py-3 last:border-b-0">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${e.tone}`}>
                <Icon name={e.icon} className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{e.text}</span>
                <span className="block text-sm text-mutedfg">{patients[e.patientId]?.displayName ?? e.patientId}</span>
              </span>
              <span className="tnum text-sm text-mutedfg">{hms(e.at)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-mutedfg">Chưa có hoạt động nào.</p>
      )}

      <h2 className="mt-8 text-xl font-semibold">Khi có cảnh báo</h2>
      <ol className="mt-4 space-y-4">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="tnum grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accentsoft font-semibold text-accent" aria-hidden>{i + 1}</span>
            <span>
              <span className="block font-medium">{title}</span>
              <span className="block text-sm text-mutedfg">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-sm text-mutedfg">PEEP không thay thế số cấp cứu 115.</p>
    </div>
  );
}
