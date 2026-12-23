import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { io } from "socket.io-client";
import type { Alert, PatientProfile } from "@peep/types";
import {
  API_URL,
  ackAlert, arriveAlert,
  dispatchAlert,
  listAlerts,
  listPatients,
  login,
  resolveAlert,
  type Session,
} from "./api.ts";
import { ROLE_VI, elapsed, hms, isOpen, isUrgent, byPriority, needsPerson, realertText } from "./labels.ts";
import { ActivityPanel, AlertRow, DataChip, LostNotice, PatientList, StatusBand, type BoardEvent, type DataState } from "./overview.tsx";
import { APP_URL, DemoStage } from "./Demo.tsx";
import { AddPatient } from "./addpatient.tsx";
import { PatientPanel, PatientView } from "./panel.tsx";
import { ChatBox, useAsk } from "./ChatBox.tsx";
import { ShiftReport } from "./report.tsx";
import { useBoardSound } from "./sound.tsx";
import { Button, Chip, ErrorNote, Icon, Logo, type IconName } from "./ui.tsx";

function useClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function App() {
  // Always start on the login page: the session lives in memory for this tab
  // only, so opening the link never jumps straight to the dashboard.
  const [session, setSession] = useState<Session | null>(null);
  const query = new URLSearchParams(location.search);
  // Inside the presentation page the board signs in to the demo account by itself.
  const staged = query.get("demo") === "dispatch";
  useEffect(() => {
    if (staged) login("disp1", "pw").then(setSession, () => {});
  }, [staged]);

  if (query.has("trinh-dien")) return <DemoStage />;
  if (!session) return <LoginGate onLogin={setSession} />;

  return <Dashboard session={session} onLogout={() => setSession(null)} />;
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
      // fetch() rejects with a TypeError (English text) when the server is unreachable.
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : "Không kết nối được máy chủ. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  const field = "focus-ring mt-1.5 min-h-12 w-full rounded-lg border border-control bg-card px-4 text-base font-normal text-fg";

  return (
    <main className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative flex flex-col justify-between overflow-hidden p-6 text-white max-lg:hidden lg:p-14">
        <img
          src="/nurse-care.jpg"
          alt="Điều dưỡng đặt tay lên vai một bệnh nhân lớn tuổi"
          className="absolute inset-0 h-full w-full object-cover object-[62%_center]"
        />
        {/* brand-teal darkening so the white wordmark and slogan stay legible */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#06252d]/92 via-[#0a3a44]/50 to-[#06252d]/70" />
        <p className="relative flex items-center gap-3">
          <Logo bare />
          <span className="font-title text-4xl leading-none tracking-wide">PEEP AI</span>
          <span className="text-3xl font-light text-white/40" aria-hidden>|</span>
          <span className="inline-flex items-center" title="Hợp tác cùng VNPT AI">
            <img src="/vnpt-logo.svg" alt="VNPT AI" className="h-6 w-auto" />
          </span>
        </p>
        <div className="relative max-w-lg">
          <p className="font-title text-[3.5rem] leading-[1.05] tracking-wide">Help without a word or a hand.</p>
          <p className="mt-4 text-lg text-white/90">Cảm biến hàm nhận ra kiểu cắn riêng của từng bệnh nhân và báo ngay cho người chăm và bệnh viện.</p>
          <p className="mt-8 text-sm text-white/75">Bản thử nghiệm chạy trên tín hiệu mô phỏng.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-4 sm:p-6">
        <form onSubmit={submit} className="glass w-full max-w-md rounded-2xl border border-white/60 p-6 shadow-[0_12px_32px_rgba(15,76,92,0.14)] sm:p-8">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <h1 className="flex items-center gap-2.5 font-title text-3xl leading-tight tracking-wide">
                PEEP AI
                <span className="text-2xl font-light text-mutedfg/60" aria-hidden>|</span>
                <img src="/vnpt-logo.svg" alt="VNPT AI" className="h-6 w-auto" />
              </h1>
              <p className="text-base text-mutedfg">Bảng điều phối bệnh viện</p>
            </div>
          </div>
          <label className="mt-7 block text-base font-semibold">
            Tài khoản
            <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          </label>
          <label className="mt-4 block text-base font-semibold">
            Mật khẩu
            <input type="password" className={field} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
          <Button type="submit" variant="primary" disabled={busy} busy={busy} className="mt-6 w-full">
            {busy ? "Đang vào…" : "Đăng nhập"}
          </Button>
          {APP_URL && <a href="?trinh-dien" className="focus-ring mt-3 flex min-h-12 items-center justify-center rounded-lg font-semibold text-accent underline">Xem trình diễn 2 phút</a>}
          <p className="mt-5 text-sm text-mutedfg">Tài khoản demo: disp1, nurse1 hoặc doc1. Mật khẩu: pw.</p>
          <p className="mt-1 text-sm text-mutedfg">PEEP không thay thế số cấp cứu 115.</p>
        </form>
      </div>
    </main>
  );
}

type LoadState = "loading" | "ready" | "error" | "expired";
type Conn = "connecting" | "online" | "offline";

function Dashboard({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [patients, setPatients] = useState<Record<string, PatientProfile>>({});
  const [conn, setConn] = useState<Conn>("connecting");
  const [load, setLoad] = useState<LoadState>("loading");
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null); // patient opened from the list
  const [events, setEvents] = useState<BoardEvent[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [lost, setLost] = useState<Alert[]>([]); // open alerts the server stopped returning
  const shown = useRef<Alert[]>([]);
  const requested = useRef(0);
  const applied = useRef(0);
  const now = useClock();
  const { token } = session;
  const sound = useBoardSound(alerts, patients);
  const onSound = useRef(sound.onEvent);
  onSound.current = sound.onEvent;

  async function refetch() {
    // Reloads overlap (button, socket events, actions). An answer that arrives
    // after a newer one was shown is dropped, so the list never steps back.
    const n = ++requested.current;
    setRefreshing(true);
    try {
      const [a, p] = await Promise.all([listAlerts(token), listPatients(token)]);
      if (n < applied.current) return;
      applied.current = n;
      const ids = new Set(a.map((x) => x.id));
      const gone = shown.current.filter((x) => isOpen(x) && !ids.has(x.id));
      if (gone.length > 0) setLost((prev) => [...prev, ...gone]);
      shown.current = a;
      setAlerts(a);
      setPatients(Object.fromEntries(p.map((x) => [x.id, x])));
      setLoad("ready");
      setUpdatedAt(Date.now());
    } catch (err) {
      if (n < applied.current) return;
      // Keep the last list on screen, but say that it may be out of date.
      setLoad(err instanceof Error && err.message.startsWith("401") ? "expired" : "error");
    } finally {
      if (n === requested.current) setRefreshing(false);
    }
  }

  useEffect(() => {
    void refetch();
    let dropped = false;
    const socket = io(API_URL, { transports: ["websocket", "polling"], auth: { token } });
    socket.on("connect", () => {
      setConn("online");
      // Events sent while the socket was down are gone, so the list on screen
      // may be wrong. Never show "online" over it without asking again.
      if (dropped) void refetch();
      dropped = false;
    });
    const onDrop = () => {
      dropped = true;
      setConn("offline");
    };
    socket.on("disconnect", onDrop);
    socket.on("connect_error", onDrop);
    socket.on("alert", (e: BoardEvent) => {
      onSound.current(e);
      if (e?.type === "alert_escalated" || e?.type === "device_offline") setEvents((prev) => [...prev, e].slice(-30));
      void refetch();
    });
    return () => {
      socket.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const sorted = useMemo(() => {
    return [...alerts].sort(byPriority(patients));
  }, [alerts, patients]);

  const openAlerts = alerts.filter(isOpen);
  const urgentCount = openAlerts.filter((a) => isUrgent(a, patients[a.patientId])).length;
  const waitingCount = openAlerts.length - urgentCount;
  const sel = alerts.find((a) => a.id === selected) ?? null;
  const viewed = viewing ? patients[viewing] ?? null : null;
  const panelOpen = sel != null || viewed != null;
  const known = updatedAt != null;
  const state: DataState = load !== "ready" ? load : conn === "online" ? "live" : conn;
  const stale = state === "error" || state === "expired" || state === "offline";
  const next = sorted.find(needsPerson);
  const lastSeen = updatedAt ? hms(updatedAt) : "";
  const deviceIssues = Object.fromEntries(events.filter((e) => e.type === "device_offline").map((e) => [e.patientId, e]));
  const patientCount = Object.keys(patients).length;

  function openAlert(id: string) {
    setViewing(null);
    setSelected(id);
  }

  function openPatient(id: string) {
    setSelected(null);
    setViewing(id);
  }

  function goTo(sectionId: string) {
    if (panelOpen && !window.matchMedia("(min-width: 64em)").matches) closePanel();
    requestAnimationFrame(() => document.getElementById(sectionId)?.scrollIntoView({ block: "start" }));
  }

  // Answered on the page from the board, so no patient data goes to the chat API.
  const chat = useAsk(token, () => {
    const open = sorted.filter(isOpen);
    if (!known) return "Chưa tải được danh sách cảnh báo nên chưa biết có ai đang gọi. Đợi vài giây rồi hỏi lại.";
    if (open.length === 0) return stale ? "Bảng đang mất kết nối nên chưa chắc có ai đang gọi hay không. Kiểm tra trực tiếp giúp mình." : "Hiện không có cảnh báo nào đang mở.";
    return [`Có ${open.length} cảnh báo đang mở:`, ...open.map((a) => `• ${patients[a.patientId]?.displayName ?? a.patientId}: đã chờ ${elapsed(a, now)}${isUrgent(a, patients[a.patientId]) ? " (khẩn)" : ""}`)].join("\n");
  });

  function openChat() {
    if (panelOpen) closePanel();
    goTo(window.matchMedia("(min-width: 64em)").matches ? "ask" : "ask-main");
  }

  async function act(fn: () => Promise<unknown>) {
    await fn();
    await refetch();
  }

  function closePanel() {
    const row = selected ? `alert-${selected}` : `patient-${viewing}`;
    setSelected(null);
    setViewing(null);
    // Return keyboard focus to the row the panel was opened from.
    requestAnimationFrame(() => document.getElementById(row)?.focus());
  }

  const renderRows = (list: Alert[]) => (
    <ul className="@container flex flex-col gap-3">
      {list.map((a) => (
        <AlertRow
          key={a.id}
          alert={a}
          patient={patients[a.patientId]}
          now={now}
          selected={a.id === selected}
          onSelect={() => openAlert(a.id)}
        />
      ))}
    </ul>
  );

  return (
    <div className="relative flex min-h-full lg:h-dvh lg:overflow-hidden">
      {/* Rail: 96px with visible labels. Phones use the top bar instead. */}
      <div className="hidden w-24 shrink-0 flex-col items-center gap-6 bg-accent px-2 py-3 text-white md:sticky md:top-0 md:flex md:h-dvh">
        <Logo bare />
        <nav aria-label="Điều hướng" className="flex w-full flex-col gap-2">
          <RailItem icon="queue" label="Cảnh báo" count={openAlerts.length} countLabel="đang mở" alerting={urgentCount > 0} onClick={() => goTo("alerts")} />
          <RailItem icon="patients" label="Bệnh nhân" count={patientCount} countLabel="đang theo dõi" onClick={() => goTo("patients")} />
          <RailItem icon="clock" label="Bàn giao" count={alerts.length} countLabel="cuộc gọi" onClick={() => goTo("report")} />
          <RailItem icon="chat" label="Hỏi đáp" onClick={openChat} />
        </nav>
        <button type="button" onClick={onLogout} className={`mt-auto ${RAIL_BUTTON}`}>
          <Icon name="exit" className="h-6 w-6" />
          Thoát
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
        <header className="glass z-20 flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/50 px-4 py-2 max-lg:sticky max-lg:top-0 max-lg:short:static sm:gap-x-4 sm:px-6">
          <span className="max-[359px]:hidden md:hidden"><Logo /></span>
          <h1 className="text-2xl font-bold tracking-tight max-md:sr-only xl:text-3xl">Bảng điều phối</h1>
          <DataChip state={state} />
          <span className="hidden lg:inline"><Chip tone="brand">Bản thử nghiệm</Chip></span>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3 sm:gap-4">
            {updatedAt && <span className="tnum hidden text-sm text-mutedfg lg:inline">Cập nhật lúc {lastSeen}</span>}
            <span className="hidden text-mutedfg md:inline">{ROLE_VI[session.user.role]}</span>
            <span className="tnum hidden text-lg font-semibold md:inline">{hms(now)}</span>
            {sound.control}
            <Button icon="refresh" busy={refreshing} onClick={() => void refetch()} className="max-md:min-w-12 max-md:px-0">
              <span className="max-md:sr-only">Tải lại</span>
            </Button>
            <Button icon="exit" onClick={onLogout} className="min-w-12 px-0 md:hidden"><span className="sr-only">Thoát</span></Button>
          </div>
        </header>

        {/* Spoken once per change, so a new urgent alert is not only visual. */}
        <p className="sr-only" role="status">
          {!stale && known && `${urgentCount} cảnh báo khẩn cấp, ${waitingCount} cảnh báo đang chờ`}
        </p>

        <div className="flex flex-1 lg:min-h-0">
          <main id="alerts" className={`min-w-0 flex-1 scroll-mt-20 p-4 sm:p-6 lg:overflow-y-auto ${panelOpen ? "hidden lg:block" : ""}`}>
            <div className="mx-auto max-w-[1240px]">
              <div className="mb-4 flex flex-col gap-3 empty:hidden">
                {state === "expired" && (
                  <ErrorNote action={<Button onClick={onLogout}>Đăng nhập lại</Button>}>
                    Phiên đăng nhập đã hết hạn. {known ? `Danh sách dừng ở lúc ${lastSeen}.` : "Đăng nhập lại để xem cảnh báo."}
                  </ErrorNote>
                )}
                {state === "error" && (
                  <ErrorNote action={<Button icon="refresh" busy={refreshing} onClick={() => void refetch()}>Thử lại</Button>}>
                    Không tải được danh sách cảnh báo. Trong lúc chờ, hãy gọi trực tiếp cho từng khoa. {known && `Màn hình đang giữ dữ liệu cũ, lúc ${lastSeen}.`}
                  </ErrorNote>
                )}
                {state === "offline" && (
                  <ErrorNote tone="warn">
                    Mất kết nối trực tiếp, đang tự nối lại. Cảnh báo mới sẽ không tự hiện. Dữ liệu trên màn hình là lúc {lastSeen}.
                  </ErrorNote>
                )}
                {lost.length > 0 && <LostNotice alerts={lost} patients={patients} onDismiss={() => setLost([])} />}
              </div>

              {load === "loading" ? (
                <div className="flex flex-col gap-3" role="status">
                  <span className="sr-only">Đang tải cảnh báo…</span>
                  {[140, 92, 92].map((h, i) => (
                    <div key={i} style={{ height: h }} className="animate-pulse rounded-xl border border-border bg-raised" />
                  ))}
                </div>
              ) : (
                <>
                  <StatusBand
                    tone={urgentCount > 0 ? (sel && isUrgent(sel, patients[sel.patientId]) ? "urgentOpen" : "urgent") : stale || !known || lost.length > 0 ? "unknown" : "calm"}
                    title={
                      !known
                        ? "Chưa có dữ liệu cảnh báo"
                        : urgentCount > 0
                          ? `${urgentCount} cảnh báo khẩn cấp`
                          : openAlerts.length > 0
                            ? `${openAlerts.length} cảnh báo đang mở`
                            : stale || lost.length > 0
                              ? "Chưa xác nhận được tình hình"
                              : "Không có cảnh báo đang mở"
                    }
                    detail={
                      !known
                        ? "Không thể biết có ai đang gọi hay không."
                        : next
                          ? `${next.realertAt != null ? realertText(next) : "Chưa ai nhận"}: ${patients[next.patientId]?.displayName ?? next.patientId}, đã chờ ${elapsed(next, now)}`
                          : openAlerts.length > 0
                            ? "Mọi cảnh báo đang mở đều đã có người nhận."
                            : stale
                              ? `Lúc ${lastSeen} không có cảnh báo nào. Có thể đã có cảnh báo mới từ đó.`
                              : lost.length > 0
                                ? "Máy chủ không báo cảnh báo nào, nhưng có cảnh báo cũ chưa rõ kết quả."
                                : `Đang theo dõi ${patientCount} bệnh nhân. Cảnh báo mới sẽ tự hiện tại đây.`
                    }
                    action={
                      next && next.id !== selected ? (
                        <button
                          type="button"
                          onClick={() => openAlert(next.id)}
                          className="focus-ring-light inline-flex min-h-12 items-center gap-2 rounded-lg border border-control bg-white px-5 font-semibold text-fg transition-colors duration-150 hover:bg-raised"
                        >
                          Mở cảnh báo này <Icon name="chevron" />
                        </button>
                      ) : undefined
                    }
                    counts={[
                      { label: "Khẩn cấp", value: known ? urgentCount : null },
                      { label: "Đang chờ", value: known ? waitingCount : null },
                      { label: "Đã đóng", value: known ? alerts.length - openAlerts.length : null },
                    ]}
                  />

                  {openAlerts.length > 0 && (
                    <section className="mt-7" aria-labelledby="open-title">
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
                        <h2 id="open-title" className="text-xl font-semibold">Hàng đợi</h2>
                        <p className="text-sm text-mutedfg">Khó thở, đau ngực trước, rồi ca khẩn, rồi ca chờ lâu nhất</p>
                      </div>
                      {renderRows(sorted.filter(isOpen))}
                    </section>
                  )}

                  {patientCount > 0 && (
                    <section id="patients" className="mt-7 scroll-mt-6" aria-labelledby="patients-title">
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
                        <h2 id="patients-title" className="text-xl font-semibold">Bệnh nhân đang theo dõi</h2>
                        <p className="text-sm text-mutedfg">Mẫu gọi cứu do VNPT AI (mô phỏng) đề xuất</p>
                      </div>
                      <AddPatient token={token} onCreated={() => void refetch()} />
                      <PatientList patients={Object.values(patients)} alerts={alerts} deviceIssues={deviceIssues} selected={viewing} onSelect={openPatient} />
                    </section>
                  )}

                  {alerts.length > openAlerts.length && (
                    <section className="mt-7" aria-labelledby="closed-title">
                      <h2 id="closed-title" className="mb-3 text-xl font-semibold">Đã đóng</h2>
                      {renderRows(sorted.filter((a) => !isOpen(a)))}
                    </section>
                  )}

                  {known && <ShiftReport alerts={alerts} patients={patients} now={now} />}
                  {/* From 1024px the chat sits in the side column instead. */}
                  <div className="mt-7 lg:hidden"><ChatBox id="ask-main" chat={chat} /></div>
                </>
              )}
            </div>
          </main>

          {/* Side panel from 1024px up; below that it takes the queue's place. */}
          <aside
            aria-label={sel ? "Chi tiết cảnh báo" : viewed ? "Hồ sơ bệnh nhân" : "Hoạt động"}
            className={`glass w-full shrink-0 border-white/50 lg:block lg:min-h-0 lg:w-[400px] lg:border-l xl:w-[460px] 2xl:w-[540px] ${panelOpen ? "" : "hidden"}`}
          >
            {sel ? (
              <PatientPanel
                key={sel.id}
                token={token}
                alert={sel}
                patient={patients[sel.patientId]}
                now={now}
                urgentCount={urgentCount}
                notice={
                  load === "expired"
                    ? "Phiên đăng nhập đã hết hạn. Quay lại hàng đợi để đăng nhập lại."
                    : load === "error" || conn === "offline"
                      ? `Mất kết nối. Thông tin này là lúc ${lastSeen}.`
                      : null
                }
                onClose={closePanel}
                onAck={() => act(() => ackAlert(token, sel.id))}
                onArrive={() => act(() => arriveAlert(token, sel.id))}
                onDispatch={() => act(() => dispatchAlert(token, sel.id))}
                onResolve={(o) => act(() => resolveAlert(token, sel.id, o))}
              />
            ) : viewed ? (
              <PatientView key={viewed.id} token={token} patient={viewed} issue={deviceIssues[viewed.id]} urgentCount={urgentCount} onClose={closePanel} />
            ) : (
              <ActivityPanel chat={chat} alerts={alerts} events={events} patients={patients} />
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

const RAIL_BUTTON =
  "focus-ring-light relative flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-lg text-sm font-semibold transition-colors duration-150 hover:bg-white/10";

function RailItem({ icon, label, count, countLabel, alerting, onClick }: { icon: IconName; label: string; count?: number; countLabel?: string; alerting?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={count == null ? label : `${label}, ${count} ${countLabel}`} className={RAIL_BUTTON}>
      <Icon name={icon} className="h-6 w-6" />
      {label}
      {count != null && <span className={`tnum absolute right-2 top-1 grid h-6 min-w-6 place-items-center rounded-full px-1.5 ${alerting ? "bg-white text-danger" : "bg-accenth text-white"}`}>{count}</span>}
    </button>
  );
}
