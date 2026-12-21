import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { io } from "socket.io-client";
import type { Alert, AlertOutcome, PatientProfile } from "@peep/types";
import {
  API_URL,
  ackAlert,
  dispatchAlert,
  getSignal,
  listAlerts,
  listPatients,
  login,
  resolveAlert,
  type PatientSignal,
  type Session,
} from "./api.ts";
import { SignalMonitor } from "./SignalMonitor.tsx";

const PATTERN_VI: Record<string, string> = {
  double_bite: "Cắn hai lần",
  triple_bite: "Cắn ba lần",
  long_clench: "Nghiến giữ lâu",
  bite_pause_bite: "Cắn – dừng – cắn",
};

const STATUS_VI: Record<Alert["status"], string> = {
  created: "Mới",
  delivered: "Mới",
  acknowledged: "Đã nhận",
  dispatched: "Đã điều xe",
  resolved: "Đã xử lý",
  cancelled: "Hủy (báo giả)",
};

const OUTCOME_VI: Record<AlertOutcome, string> = {
  real_emergency: "Cấp cứu thật",
  false_alarm: "Báo giả",
  test: "Thử nghiệm",
};

const isOpen = (a: Alert) => a.status !== "resolved" && a.status !== "cancelled";
const isUrgent = (a: Alert, p?: PatientProfile) =>
  (p?.dependencyLevel === "high" || a.notified.includes("dispatcher")) && isOpen(a);

function patientLocation(p?: PatientProfile): string {
  if (!p) return "";
  if (p.locationType === "ward") return `Phòng ${p.location.room ?? "?"} · Khoa ${p.location.ward ?? "?"}`;
  return p.location.address ?? "Tại nhà";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter((w) => !/^\d+$/.test(w));
  const pick = parts.length ? parts : name.trim().split(/\s+/);
  return pick.slice(-2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

function useClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function age(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(1, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function hms(ms: number): string {
  return new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function App() {
  const [session, setSession] = useState<Session | null>(() => {
    const raw = localStorage.getItem("peep.session");
    return raw ? (JSON.parse(raw) as Session) : null;
  });

  if (!session) return <LoginGate onLogin={(s) => {
    localStorage.setItem("peep.session", JSON.stringify(s));
    setSession(s);
  }} />;

  return <Dashboard session={session} onLogout={() => {
    localStorage.removeItem("peep.session");
    setSession(null);
  }} />;
}

function LoginGate({ onLogin }: { onLogin: (s: Session) => void }) {
  const [username, setUsername] = useState("disp1");
  const [password, setPassword] = useState("pw");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(await login(username, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập thất bại");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-border bg-card p-7 shadow-2xl shadow-black/40">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div>
            <h1 className="text-lg font-semibold leading-tight">PEEP</h1>
            <p className="text-xs text-mutedfg">Bảng điều phối bệnh viện</p>
          </div>
        </div>
        <label className="mt-6 block text-sm text-mutedfg">
          Tài khoản
          <input
            className="mt-1.5 w-full rounded-xl border border-border bg-raised px-3.5 py-2.5 text-fg outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
          />
        </label>
        <label className="mt-3 block text-sm text-mutedfg">
          Mật khẩu
          <input
            type="password"
            className="mt-1.5 w-full rounded-xl border border-border bg-raised px-3.5 py-2.5 text-fg outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/40"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-6 h-11 w-full rounded-xl bg-accent font-semibold text-bg outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-60"
        >
          {busy ? "Đang vào…" : "Đăng nhập"}
        </button>
        <p className="mt-4 text-xs text-mutedfg">Thử: disp1 / nurse1 / doc1, mật khẩu pw</p>
      </form>
    </div>
  );
}

function Dashboard({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [patients, setPatients] = useState<Record<string, PatientProfile>>({});
  const [connected, setConnected] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const now = useClock();
  const { token } = session;

  async function refetch() {
    try {
      const [a, p] = await Promise.all([listAlerts(token), listPatients(token)]);
      setAlerts(a);
      setPatients(Object.fromEntries(p.map((x) => [x.id, x])));
    } catch {
      /* transient; the socket will prompt another refetch */
    }
  }

  useEffect(() => {
    void refetch();
    const socket = io(API_URL, { transports: ["websocket", "polling"] });
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("alert", () => void refetch());
    return () => {
      socket.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const sorted = useMemo(() => {
    return [...alerts].sort((a, b) => {
      if (isOpen(a) !== isOpen(b)) return isOpen(a) ? -1 : 1;
      const ua = isUrgent(a, patients[a.patientId]);
      const ub = isUrgent(b, patients[b.patientId]);
      if (ua !== ub) return ua ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
  }, [alerts, patients]);

  const openAlerts = alerts.filter(isOpen);
  const urgentCount = openAlerts.filter((a) => isUrgent(a, patients[a.patientId])).length;
  const waitingCount = openAlerts.length - urgentCount;
  const sel = alerts.find((a) => a.id === selected) ?? null;

  async function act(fn: () => Promise<unknown>) {
    await fn();
    await refetch();
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 border-b border-border/70 bg-card/60 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div className="leading-tight">
            <h1 className="font-semibold">PEEP · Điều phối</h1>
            <p className="text-xs text-mutedfg">Bảng cấp cứu bệnh viện</p>
          </div>
        </div>

        <div className="ml-2 flex items-center gap-2">
          <Stat tone="danger" label="Khẩn cấp" value={urgentCount} />
          <Stat tone="warn" label="Đang chờ" value={waitingCount} />
        </div>

        <div className="ml-auto flex items-center gap-4">
          <span className="hidden items-center gap-2 text-sm text-mutedfg sm:flex">
            <span className={`h-2.5 w-2.5 rounded-full ${connected ? "bg-ok" : "bg-danger"} ${connected ? "" : "animate-pulse"}`} aria-hidden />
            {connected ? "Trực tuyến" : "Mất kết nối"}
          </span>
          <span className="hidden text-sm tnum text-mutedfg md:inline">{hms(now)}</span>
          <span className="rounded-full border border-border bg-raised px-2.5 py-1 text-xs text-mutedfg">{session.user.role}</span>
          <button
            onClick={onLogout}
            className="h-9 rounded-xl border border-border px-3 text-sm outline-none hover:border-mutedfg focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            Thoát
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <p className="mb-3 px-1 text-sm text-mutedfg">
            Hàng đợi cảnh báo, sắp theo mức khẩn và thời gian
          </p>
          <ul className="flex flex-col gap-2.5">
            {sorted.map((a) => (
              <AlertRow
                key={a.id}
                alert={a}
                patient={patients[a.patientId]}
                now={now}
                selected={a.id === selected}
                onSelect={() => setSelected(a.id)}
              />
            ))}
            {sorted.length === 0 && (
              <li className="rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center text-mutedfg">
                Chưa có cảnh báo nào. Hàng đợi sẽ tự cập nhật khi có tín hiệu HELP.
              </li>
            )}
          </ul>
        </main>

        <aside className="hidden w-[300px] shrink-0 overflow-y-auto border-l border-border/70 bg-card/40 lg:block xl:w-[460px]">
          {sel ? (
            <PatientPanel
              key={sel.id}
              token={token}
              alert={sel}
              patient={patients[sel.patientId]}
              now={now}
              onAck={() => act(() => ackAlert(token, sel.id))}
              onDispatch={() => act(() => dispatchAlert(token, sel.id))}
              onResolve={(o) => act(() => resolveAlert(token, sel.id, o))}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center text-mutedfg">
              <WaveGlyph />
              <p className="mt-4 text-sm">Chọn một cảnh báo để xem bệnh nhân và tín hiệu cảm biến.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function AlertRow({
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
  const accent = urgent ? "before:bg-danger" : open ? "before:bg-warn" : "before:bg-border";
  const name = patient?.displayName ?? alert.patientId;

  return (
    <li>
      <button
        onClick={onSelect}
        className={`relative flex w-full items-center gap-3.5 overflow-hidden rounded-2xl border bg-card px-4 py-3.5 text-left outline-none transition-colors before:absolute before:inset-y-0 before:left-0 before:w-1.5 ${accent} hover:border-mutedfg focus-visible:ring-2 focus-visible:ring-accent/50 ${
          selected ? "border-accent ring-1 ring-accent/40" : "border-border"
        } ${open ? "" : "opacity-60"}`}
      >
        <span
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-semibold ${
            urgent ? "bg-danger/15 text-danger" : "bg-raised text-mutedfg"
          }`}
          aria-hidden
        >
          {initials(name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold">{name}</span>
            {urgent && (
              <span className="rounded-md bg-danger/15 px-1.5 py-0.5 text-xs font-bold tracking-wide text-danger">KHẨN</span>
            )}
            {alert.repeatCount > 0 && (
              <span className="rounded-md bg-raised px-1.5 py-0.5 text-xs tnum text-mutedfg">×{alert.repeatCount + 1}</span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-sm text-mutedfg">
            {patientLocation(patient)} · {PATTERN_VI[patient?.helpPatternId ?? ""] ?? "HELP"}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-2xl font-semibold tnum leading-none">{age(now - alert.createdAt)}</span>
          <span className={`mt-1 inline-block rounded-md px-1.5 py-0.5 text-xs ${open ? "bg-raised text-mutedfg" : "bg-ok/15 text-ok"}`}>
            {STATUS_VI[alert.status]}
          </span>
        </span>
      </button>
    </li>
  );
}

function PatientPanel({
  token,
  alert,
  patient,
  now,
  onAck,
  onDispatch,
  onResolve,
}: {
  token: string;
  alert: Alert;
  patient?: PatientProfile;
  now: number;
  onAck: () => void;
  onDispatch: () => void;
  onResolve: (o: AlertOutcome) => void;
}) {
  const open = isOpen(alert);
  const urgent = isUrgent(alert, patient);
  const name = patient?.displayName ?? alert.patientId;
  const [signal, setSignal] = useState<PatientSignal | null>(null);

  useEffect(() => {
    let live = true;
    setSignal(null);
    getSignal(token, alert.patientId).then((s) => live && setSignal(s)).catch(() => {});
    return () => { live = false; };
  }, [token, alert.patientId]);

  const timeline: { label: string; at?: number }[] = [
    { label: "Nhận tín hiệu HELP", at: alert.createdAt },
    { label: "Gửi tới người chăm / bệnh viện", at: alert.deliveredAt },
    { label: "Nhân viên xác nhận", at: alert.acknowledgedAt },
    { label: "Điều xe cấp cứu", at: alert.dispatchedAt },
    { label: "Đã xử lý", at: alert.resolvedAt },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-border/70 px-5 py-4">
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-base font-semibold ${urgent ? "bg-danger/15 text-danger" : "bg-accent/12 text-accent"}`} aria-hidden>
          {initials(name)}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-lg font-semibold">{name}</h2>
            {urgent && <span className="rounded-md bg-danger/15 px-1.5 py-0.5 text-xs font-bold text-danger">KHẨN</span>}
          </div>
          <p className="truncate text-sm text-mutedfg">{patientLocation(patient)}</p>
        </div>
        <span className="ml-auto text-right">
          <span className="block text-sm text-mutedfg">Thời gian</span>
          <span className="block text-xl font-semibold tnum">{age(now - alert.createdAt)}</span>
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {/* signal monitor — the sensor evidence behind the alert */}
        <section className="rounded-2xl border border-border bg-bg/60 p-3">
          <div className="mb-1 flex items-baseline justify-between px-1">
            <h3 className="text-sm font-semibold">Tín hiệu cảm biến hàm</h3>
            <span className="text-xs text-mutedfg">lực cắn 0–1 · mô phỏng</span>
          </div>
          {signal ? (
            <>
              <SignalMonitor signal={signal} />
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-mutedfg">
                <span className="flex items-center gap-1.5"><span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-accent text-[8px] font-bold text-bg">1</span>Cắn tạo HELP</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-mutedfg" />Sự kiện khác</span>
                <span className="flex items-center gap-1.5"><span className="h-0 w-3 border-t-2 border-dashed border-warn" />ngưỡng</span>
                <span className="ml-auto">
                  {signal.help.matched ? (
                    <span className="font-medium text-accent">✓ Khớp mẫu {PATTERN_VI[signal.helpPatternId] ?? signal.helpPatternId}</span>
                  ) : (
                    <span>Không khớp mẫu</span>
                  )}
                </span>
              </div>
            </>
          ) : (
            <div className="grid h-[170px] place-items-center text-sm text-mutedfg">Đang tải tín hiệu…</div>
          )}
        </section>

        <p className="mt-3 flex items-center gap-1.5 text-xs text-mutedfg">
          <span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-semibold text-accent">VNPT AI</span>
          chọn mẫu HELP theo hồ sơ bệnh nhân để tránh báo giả.
        </p>

        {/* patient facts */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Fact label="Mức phụ thuộc" value={patient?.dependencyLevel === "high" ? "Cao" : "Thường"} tone={patient?.dependencyLevel === "high" ? "danger" : undefined} />
          <Fact label="Trạng thái" value={STATUS_VI[alert.status]} />
          <Fact label="Mẫu HELP" value={PATTERN_VI[patient?.helpPatternId ?? ""] ?? "—"} />
          <Fact label="Mẫu hủy" value={PATTERN_VI[patient?.cancelPatternId ?? ""] ?? "—"} />
          <Fact label="Bệnh lý" value={patient?.conditions.join(", ") || "—"} wide />
          {alert.outcome && <Fact label="Kết quả" value={OUTCOME_VI[alert.outcome]} wide />}
        </div>

        {/* alert timeline */}
        <section className="mt-5">
          <h3 className="mb-2 text-sm font-semibold">Diễn biến</h3>
          <ol className="space-y-0">
            {timeline.map((step, i) => {
              const done = step.at != null;
              return (
                <li key={i} className="flex gap-3">
                  <span className="flex flex-col items-center">
                    <span className={`mt-1 h-2.5 w-2.5 rounded-full ${done ? "bg-accent" : "border border-border bg-transparent"}`} />
                    {i < timeline.length - 1 && <span className={`w-px flex-1 ${done ? "bg-accent/40" : "bg-border"}`} />}
                  </span>
                  <span className={`pb-3 text-sm ${done ? "" : "text-mutedfg"}`}>
                    {step.label}
                    {done && <span className="ml-2 tnum text-xs text-mutedfg">{hms(step.at!)}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        {patient?.emergencyContacts.length ? (
          <section className="mt-2">
            <h3 className="mb-2 text-sm font-semibold">Liên hệ khẩn</h3>
            <div className="space-y-1.5">
              {patient.emergencyContacts.map((c, i) => (
                <div key={i} className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-sm">
                  <span>{c.name}</span>
                  <a href={`tel:${c.phone}`} className="tnum text-accent">{c.phone}</a>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* actions pinned to the bottom */}
      <div className="border-t border-border/70 p-4">
        {open ? (
          <div className="space-y-2">
            <div className="flex gap-2">
              {alert.status !== "acknowledged" && (
                <button onClick={onAck} className="h-11 flex-1 rounded-xl bg-ok font-semibold text-bg outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ok/50">
                  Đã nhận
                </button>
              )}
              <button onClick={onDispatch} className="h-11 flex-1 rounded-xl bg-warn font-semibold text-bg outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-warn/50">
                Điều xe cấp cứu
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <ResolveBtn onClick={() => onResolve("real_emergency")}>Cấp cứu thật</ResolveBtn>
              <ResolveBtn onClick={() => onResolve("false_alarm")}>Báo giả</ResolveBtn>
              <ResolveBtn onClick={() => onResolve("test")}>Thử</ResolveBtn>
            </div>
          </div>
        ) : (
          <p className="rounded-xl bg-raised p-3 text-center text-sm text-mutedfg">Cảnh báo đã đóng.</p>
        )}
        <p className="mt-3 text-center text-xs text-mutedfg">PEEP không thay thế số cấp cứu 115.</p>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "danger" | "warn" }) {
  const c = tone === "danger" ? "text-danger" : "text-warn";
  return (
    <span className="flex items-center gap-2 rounded-xl border border-border bg-raised/60 px-3 py-1.5">
      <span className={`text-xl font-semibold tnum ${c} ${tone === "danger" && value > 0 ? "animate-pulse" : ""}`}>{value}</span>
      <span className="text-xs text-mutedfg">{label}</span>
    </span>
  );
}

function Fact({ label, value, wide, tone }: { label: string; value: string; wide?: boolean; tone?: "danger" }) {
  return (
    <div className={`rounded-xl border border-border bg-card px-3 py-2 ${wide ? "col-span-2" : ""}`}>
      <dt className="text-xs text-mutedfg">{label}</dt>
      <dd className={`mt-0.5 text-sm font-medium ${tone === "danger" ? "text-danger" : ""}`}>{value}</dd>
    </div>
  );
}

function ResolveBtn({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="h-10 rounded-xl border border-border px-1 text-xs outline-none hover:border-mutedfg focus-visible:ring-2 focus-visible:ring-accent/50"
    >
      {children}
    </button>
  );
}

function Logo() {
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent" aria-hidden>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12h3l2-6 4 13 3-9 2 4h6" />
      </svg>
    </span>
  );
}

function WaveGlyph() {
  return (
    <svg viewBox="0 0 120 48" className="h-14 w-32 text-border" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 24h18l6-16 10 32 7-22 5 12h8l6-10 9 20 6-14 4 8h18" />
    </svg>
  );
}
