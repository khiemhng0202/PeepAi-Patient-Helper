import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Alert } from "@peep/types";
import { colors, fonts, shared } from "./theme";
import type { Strings } from "./i18n";
import { ApiError, ackAlert, arriveAlert, caregiverAlerts, getSignal, me, pairCode, type PatientSignal, type PatientWithHealth, type Session } from "./api";
import { SignalTrace } from "./SignalTrace";
import { AddPatient } from "./AddPatient";
import { SmartBot } from "./SmartBot";
import { Card115View } from "./Card115";
import { PushPanel } from "./PushPanel";
import { pushState, syncPush } from "./push";
import { ShiftCheck } from "./ShiftCheck";
import { byPriority, isDanger, isWithPatient, needsPerson } from "./urgency";
import { useSpeaker } from "./VoiceCall";
import { needText } from "./voiceAnswers";
import { EarsPanel, EarsPill, useEars } from "./Ears";
import { canHearCries, canListen, chime, chimeDanger, say } from "./voice";
import { Button, Chip, Enter, Icon, Notice, PatternGlyph, type IconName } from "./ui";

const isOpen = (a: Alert) => a.status !== "resolved" && a.status !== "cancelled";
const callable = (phone: string) => /^[+\d][\d\s-]{5,}$/.test(phone); // masked 090xxxxxxx fails
const dial = (phone: string) => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`);
const hm = (ms: number) => new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const dmy = (ms: number) => new Date(ms).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });

function age(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}:${String(s % 60).padStart(2, "0")}` : `${s}s`;
}
function placeOf(p?: PatientWithHealth): string {
  if (!p) return "";
  return p.location.room ? `Phòng ${p.location.room}${p.location.ward ? ` · ${p.location.ward}` : ""}` : p.location.address ?? "";
}

const inOrder = <T,>(asIs: boolean, list: T[]) => (asIs ? list : [...list].reverse());

export function CaregiverScreen({ session, t, onExpired, onPush }: { session: Session; t: Strings; onExpired?: () => void; onPush?: () => void }) {
  const { token } = session;
  const [name, setName] = useState("");
  const [patients, setPatients] = useState<PatientWithHealth[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [tab, setTab] = useState<"alerts" | "patients" | "smartbot">("alerts");
  const [view, setView] = useState<"open" | "history">("open");
  const [openPatient, setOpenPatient] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // When the server last answered: a phone that is cut off must say so, not look calm.
  const [heardAt, setHeardAt] = useState(() => Date.now());
  const [newBar, setNewBar] = useState(false);
  const speaker = useSpeaker("alertSound");
  // "PEEP ơi" from any tab opens SmartBot with the microphone already on.
  const [called, setCalled] = useState(false);
  const ears = useEars(t, "caregiver", {
    wake: () => {
      goTab("smartbot");
      setCalled(true);
    },
  });
  const prevOpen = useRef(0);

  useEffect(() => {
    let live = true;
    let fresh = false; // registered for push since the server was last out of reach
    async function tick() {
      try {
        const m = await me(token);
        if (live && "patients" in m) {
          setPatients(m.patients);
          setName(m.account.displayName);
        }
        const al = await caregiverAlerts(token);
        if (!live) return;
        setAlerts(al);
        setHeardAt(Date.now());
        if (!fresh && pushState() === "on") {
          fresh = true;
          syncPush(token).catch(() => (fresh = false));
        }
      } catch (e) {
        fresh = false; // it may have restarted and forgotten this phone
        if (live && e instanceof ApiError && e.status === 401) onExpired?.();
      }
    }
    void tick();
    const poll = setInterval(tick, 3000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      live = false;
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [token, onExpired]);

  const cut = now - heardAt > 12_000;
  useEffect(() => {
    if (!cut || !speaker.on) return;
    const warn = () => {
      chime();
      setTimeout(() => say(t.cut_say, t.speechLang), 1000);
    };
    warn();
    const id = setInterval(warn, 60_000);
    return () => clearInterval(id);
  }, [cut, speaker.on]);

  const open = alerts.filter(isOpen).sort(byPriority);
  const history = alerts.filter((a) => !isOpen(a)).sort((a, b) => b.createdAt - a.createdAt);
  const patientOf = (id: string) => patients.find((p) => p.id === id);

  useEffect(() => {
    if (open.length > prevOpen.current && tab !== "alerts") setNewBar(true);
    prevOpen.current = open.length;
  }, [open.length, tab]);

  // Ring and read out each new call, then ring again every minute while nobody has taken it, or
  // every 20 seconds for a dangerous need. A call that needs a person again counts as new; so does
  // one that turns dangerous while somebody is still on the way.
  const unanswered = open.filter((a) => needsPerson(a) || (isDanger(a) && a.arrivedAt == null));
  const announced = useRef(new Map<string, string>());
  const mark = (a: Alert) => `${a.need ?? ""}:${a.repeatCount}${isDanger(a) ? "!" : ""}${a.realertAt ?? ""}:${a.needDetail ?? ""}`;
  const newest = unanswered.map((a) => `${a.id}:${mark(a)}`).join();
  useEffect(() => {
    const fresh = unanswered.filter((a) => announced.current.get(a.id) !== mark(a));
    if (fresh.length === 0 || patients.length === 0) return;
    // "Đau" became "đau, ở bụng": say it, but do not ring again.
    const ring = fresh.some((a) => announced.current.get(a.id)?.split(":").slice(0, 2).join(":") !== mark(a).split(":").slice(0, 2).join(":"));
    for (const a of fresh) announced.current.set(a.id, mark(a));
    if (!speaker.on) return;
    if (ring) (fresh.some(isDanger) ? chimeDanger : chime)();
    const text = fresh
      .map((a) => {
        const p = patientOf(a.patientId);
        if (a.realertAt != null) return (a.realertReason === "recalled" ? t.sayRecalled : t.sayLate).replace("{name}", p?.displayName ?? "").replace("{place}", placeOf(p).replace("·", ","));
        return t.sayAlert.replace("{name}", p?.displayName ?? "").replace("{place}", placeOf(p).replace("·", ",")).replace("{need}", a.need ? `${t.needLabel} ${needText(a, t)}.` : "");
      })
      .join(" ");
    // Not cleared on re-render: a poll arriving within this second must not swallow the name.
    setTimeout(() => say(text, t.speechLang), 1000);
  }, [newest, patients.length]);
  const waiting = open.filter(needsPerson);
  const waitingNow = waiting.length === 0 ? null : waiting.some(isDanger) ? "danger" : "calm";
  useEffect(() => {
    if (!waitingNow || !speaker.on) return;
    const id = waitingNow === "danger" ? setInterval(chimeDanger, 20_000) : setInterval(chime, 60_000);
    return () => clearInterval(id);
  }, [waitingNow, speaker.on]);

  async function reply(a: Alert, send: typeof ackAlert) {
    setPending(a.id);
    setFailed(null);
    try {
      const next = await send(token, a.id);
      setAlerts((prev) => prev.map((x) => (x.id === a.id ? next : x)));
    } catch {
      setFailed(a.id);
    } finally {
      setPending(null);
    }
  }

  function goTab(next: "alerts" | "patients" | "smartbot") {
    setTab(next);
    setOpenPatient(null);
    setAdding(false);
    if (next === "alerts") setNewBar(false);
  }

  return (
    <View style={{ flex: 1 }}>
      {newBar && (
        <Pressable onPress={() => goTab("alerts")} style={styles.newBar} accessibilityRole="button">
          <Icon name="alert" size={20} color={colors.onAccent} />
          <Text style={styles.newBarText}>{t.newAlert}</Text>
        </Pressable>
      )}

      {cut && <Notice tone="danger" icon="offline" style={{ marginHorizontal: 16, marginBottom: 8 }}>{t.cut_note}</Notice>}
      <View style={{ flex: 1 }}>
        {tab === "alerts" && (
          <ScrollView contentContainerStyle={[shared.page, { paddingTop: 10 }]}>
            <Text style={[shared.h1, { marginBottom: 12 }]} accessibilityRole="header">{t.greet.replace("{name}", name)}</Text>
            {/* A call comes before the settings. Keys, so a check in progress moves down instead of starting over. */}
            {inOrder(open.length > 0, [
              <View key="calls">
                <View style={styles.viewRow}>
                  <Seg on={view === "open"} label={`${t.openView} (${open.length})`} onPress={() => setView("open")} />
                  <Seg on={view === "history"} label={t.historyView} onPress={() => setView("history")} />
                </View>
                {view === "open" ? (
                  open.length === 0 ? (
                    <Empty icon="bell" title={t.noOpenAlerts} hint={t.noOpenAlertsHint} />
                  ) : (
                    open.map((a) => <OpenCard key={a.id} a={a} p={patientOf(a.patientId)} now={now} t={t} pending={pending === a.id} failed={failed === a.id} onAck={() => reply(a, ackAlert)} onArrive={() => reply(a, arriveAlert)} />)
                  )
                ) : history.length === 0 ? (
                  <Empty icon="check" title={t.noHistory} hint="" />
                ) : (
                  history.map((a) => <HistoryCard key={a.id} a={a} p={patientOf(a.patientId)} t={t} selfId={session.user.userId} />)
                )}
              </View>,
              <View key="settings" style={open.length > 0 && { marginTop: 20 }}>
                <Button icon="sound" label={t.alertSound} hint={speaker.on ? t.alertSoundOn : t.speakOff} onPress={speaker.toggle} style={{ minHeight: 64, marginBottom: 12 }} />
                <PushPanel token={token} t={t} onChange={() => onPush?.()} />
                <ShiftCheck token={token} patients={patients} soundOn={speaker.on} onSoundOn={speaker.toggle} t={t} />
                {canListen && canHearCries && <View style={{ marginBottom: 12 }}><EarsPanel t={t} ears={ears} cry={false} /></View>}
              </View>,
            ])}
            <Text style={shared.footer}>{t.notReplace115}</Text>
          </ScrollView>
        )}

        {tab === "patients" &&
          (adding ? (
            <AddPatient token={token} t={t} onDone={() => setAdding(false)} />
          ) : openPatient ? (
            <PatientPage token={token} t={t} patient={patientOf(openPatient)} onBack={() => setOpenPatient(null)} />
          ) : (
            <ScrollView contentContainerStyle={[shared.page, { paddingTop: 10 }]}>
              <Text style={[shared.h1, { marginBottom: 12 }]} accessibilityRole="header">{t.tabPatients}</Text>
              {patients.length === 0 ? (
                <View style={{ marginTop: 24 }}>
                  <Button variant="primary" icon="users" label={t.addFirstPatient} onPress={() => setAdding(true)} style={{ minHeight: 64 }} />
                </View>
              ) : (
                <>
                  {[...patients]
                    .sort((a, b) => Number(open.some((x) => x.patientId === b.id)) - Number(open.some((x) => x.patientId === a.id)))
                    .map((p) => {
                      const calling = open.some((x) => x.patientId === p.id);
                      return (
                        <Pressable key={p.id} onPress={() => setOpenPatient(p.id)} style={[shared.card, styles.pRow, calling && styles.pRowCalling]} accessibilityRole="button">
                          <View style={{ flex: 1 }}>
                            <Text style={styles.pName}>{p.displayName}</Text>
                            <Text style={shared.muted}>{placeOf(p)}</Text>
                          </View>
                          {calling && <Chip tone="danger" icon="alert">{t.needsHelp}</Chip>}
                          <Icon name="chevron" color={colors.control} />
                        </Pressable>
                      );
                    })}
                  <Button icon="users" label={t.addPatient} onPress={() => setAdding(true)} style={{ minHeight: 56, marginTop: 8 }} />
                </>
              )}
            </ScrollView>
          ))}

        {tab === "smartbot" && <SmartBot token={token} role="caregiver" t={t} listenNow={called} onListening={() => setCalled(false)} />}
      </View>

      <EarsPill t={t} ears={ears} />
      {ears.setup}
      <View style={styles.tabbar}>
        <Tab icon="alert" label={t.tabAlerts} on={tab === "alerts"} badge={open.length} onPress={() => goTab("alerts")} />
        <Tab icon="users" label={t.tabPatients} on={tab === "patients"} onPress={() => goTab("patients")} />
        <Tab icon="chat" label={t.tabSmartBot} on={tab === "smartbot"} onPress={() => goTab("smartbot")} />
      </View>
    </View>
  );
}

function OpenCard({ a, p, now, t, pending, failed, onAck, onArrive }: { a: Alert; p?: PatientWithHealth; now: number; t: Strings; pending: boolean; failed: boolean; onAck: () => void; onArrive: () => void }) {
  const [card, setCard] = useState(false);
  const again = a.realertAt != null;
  const here = isWithPatient(a);
  const danger = isDanger(a);
  const fresh = a.status === "created" || a.status === "delivered";
  const acked = a.status === "acknowledged";
  const willEscalate = fresh && a.escalatesAt != null && a.escalatesAt > now;
  const atHospital = fresh && a.escalatesAt == null && a.notified.includes("dispatcher");
  const contacts = p?.emergencyContacts ?? [];
  return (
    <Enter style={[shared.card, styles.solid, { marginBottom: 14 }, (fresh || again) && styles.cardFresh]}>
      <View style={styles.cardTop}>
        {again ? <Chip tone="danger" icon="alert">{a.realertReason === "recalled" ? t.recalledChip : t.lateChip}</Chip> : here ? <Chip tone="ok" icon="check">{t.arrivedChip}</Chip> : fresh ? <Chip tone="danger" icon="alert">{t.needsHelp}</Chip> : acked ? <Chip tone="info" icon="check">{t.acknowledged}</Chip> : <Chip tone="info" icon="truck">{t.dispatched}</Chip>}
        <Text style={styles.age}>{age(now - a.createdAt)}</Text>
      </View>
      <Text style={styles.pName}>{p?.displayName ?? a.patientId}</Text>
      <Text style={shared.muted}>{placeOf(p)}</Text>
      {a.need && <Text style={[styles.need, danger && styles.needDanger]}>{t.needLabel} {needText(a, t)}</Text>}
      {danger && !here && <Text style={styles.repeat}>{t.dangerNow}</Text>}
      {a.repeatCount > 0 && <Text style={styles.repeat}>{t.calledTimes.replace("{n}", String(a.repeatCount + 1))}</Text>}
      {willEscalate && <Notice tone="warn" icon="truck" style={{ marginTop: 10 }}>{t.willEscalate.replace("{t}", age(a.escalatesAt! - now))}</Notice>}
      {atHospital && <Notice tone="info" icon="truck" style={{ marginTop: 10 }}>{t.atHospital}</Notice>}
      {again && <Notice tone="danger" icon="bell" style={{ marginTop: 12 }}>{a.realertReason === "recalled" ? t.recalledNote : t.lateNote}</Notice>}
      {here && <Notice tone="ok" icon="check" style={{ marginTop: 12 }}>{t.arrivedNote.replace("{time}", hm(a.arrivedAt!))}</Notice>}
      {acked && !again && !here && <Notice tone="ok" icon="check" style={{ marginTop: 12 }}>{t.ackedMessage}</Notice>}
      {!here && (fresh ? (
        <>
          <Button variant="primary" label={pending ? t.sending : t.onMyWay} busy={pending} onPress={onAck} style={{ minHeight: 60, marginTop: 12 }} />
          <Button label={t.arrived} disabled={pending} onPress={onArrive} style={{ minHeight: 52, marginTop: 10 }} />
        </>
      ) : (
        <>
          <Button variant="primary" icon="check" label={pending ? t.sending : t.arrived} hint={a.arriveBy != null && a.arriveBy > now ? t.arriveBy.replace("{t}", age(a.arriveBy - now)) : undefined} busy={pending} onPress={onArrive} style={{ minHeight: 64, marginTop: 12 }} />
          {again && <Button label={t.stillComing} disabled={pending} onPress={onAck} style={{ minHeight: 52, marginTop: 10 }} />}
        </>
      ))}
      {failed && <Notice tone="danger" icon="offline" style={{ marginTop: 10 }}>{t.ackFailed}</Notice>}
      <View style={styles.calls}>
        <Button icon="phone" label={t.call115} hint={t.dials115} onPress={() => (setCard(true), dial("115"))} style={styles.callBtn} />
        {!card && <Button icon="chat" label={t.c115_title} onPress={() => setCard(true)} style={styles.callBtn} />}
        {contacts.map((c, i) =>
          callable(c.phone) ? (
            <Button key={i} icon="phone" label={c.name} hint={c.phone} onPress={() => dial(c.phone)} style={styles.callBtn} />
          ) : (
            <View key={i} style={[styles.callBtn, styles.contactStatic]}>
              <Text style={styles.contactName}>{c.name}</Text>
              <Text style={shared.muted}>{c.phone}</Text>
            </View>
          ),
        )}
      </View>
      {card && <Card115View a={a} p={p} now={now} t={t} onClose={() => setCard(false)} />}
    </Enter>
  );
}

function HistoryCard({ a, p, t, selfId }: { a: Alert; p?: PatientWithHealth; t: Strings; selfId: string }) {
  const outcome = (t[`outcome_${a.outcome}` as keyof Strings] as string) || "";
  const lasted = a.resolvedAt ? age(a.resolvedAt - a.createdAt) : "";
  const who = a.acknowledgedByUserId ? (a.acknowledgedByUserId === selfId ? t.caregiver : t.patient) : "";
  return (
    <View style={[shared.card, styles.solid, { marginBottom: 12 }]}>
      <View style={styles.cardTop}>
        <Text style={styles.pName}>{p?.displayName ?? a.patientId}</Text>
        <Text style={shared.muted}>{dmy(a.createdAt)} {hm(a.createdAt)}</Text>
      </View>
      <Text style={shared.muted}>
        {!!outcome && `${outcome}`}
        {!!lasted && ` · ${t.lasted} ${lasted}`}
        {!!who && ` · ${t.answeredLabel}: ${who}`}
      </Text>
    </View>
  );
}

function PatientPage({ token, t, patient, onBack }: { token: string; t: Strings; patient?: PatientWithHealth; onBack: () => void }) {
  const [signal, setSignal] = useState<PatientSignal | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!patient) return;
    let live = true;
    getSignal(token, patient.id, "live").then((s) => live && setSignal(s)).catch(() => {});
    return () => {
      live = false;
    };
  }, [token, patient?.id]);

  if (!patient) return null;
  const pn = (t[`pattern_${patient.helpPatternId}` as keyof Strings] as string) || "";
  const h = patient.sensorHealth;
  const sensor = h && h.connected === false ? t.sensorLost : h && h.batteryPct != null ? `${t.sensorConnected} ${h.batteryPct}%` : t.sensorSim;

  async function makeCode() {
    setBusy(true);
    try {
      setCode((await pairCode(token, patient!.id)).code);
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={[shared.page, { paddingTop: 10 }]}>
      <Button label={t.back} icon="back" onPress={onBack} style={{ alignSelf: "flex-start", marginBottom: 10 }} />
      <Text style={[shared.h1]} accessibilityRole="header">{patient.displayName}</Text>
      <Text style={shared.muted}>{placeOf(patient)}</Text>
      <View style={{ marginTop: 8 }}>
        <Chip tone={h && h.connected === false ? "danger" : "info"} icon="bell">{sensor}</Chip>
      </View>

      <View style={styles.signalCard}>
        <Text style={styles.signalTitle}>{t.yourSignal}</Text>
        {signal && (
          <View accessible accessibilityRole="image" accessibilityLabel={t.signalCaption}>
            <SignalTrace signal={signal} thresholdLabel={t.threshold} dark />
          </View>
        )}
      </View>
      <View style={styles.patternRow}>
        <PatternGlyph id={patient.helpPatternId} />
        <View style={{ flex: 1 }}>
          <Text style={shared.muted}>{t.yourPattern}</Text>
          <Text style={shared.h2}>{pn}</Text>
        </View>
      </View>
      <Notice tone="info" icon="bell" style={{ marginTop: 10 }}>{t.patternPending}</Notice>

      <Text style={[shared.h2, { marginTop: 20, marginBottom: 8 }]}>{t.emergencyContactsLabel}</Text>
      {patient.emergencyContacts.length === 0 ? (
        <Text style={shared.muted}>{t.noContacts}</Text>
      ) : (
        patient.emergencyContacts.map((c, i) =>
          callable(c.phone) ? (
            <Button key={i} icon="phone" label={`${c.name} · ${c.phone}`} onPress={() => dial(c.phone)} style={{ minHeight: 52, marginBottom: 8 }} />
          ) : (
            <Text key={i} style={[shared.body, { marginBottom: 8 }]}>{c.name} · {c.phone}</Text>
          ),
        )
      )}

      {code ? (
        <View style={[shared.card, styles.solid, { marginTop: 16, alignItems: "center" }]}>
          <Text style={shared.muted}>{t.pairCodeTitle}</Text>
          <Text style={styles.bigCode}>{code}</Text>
          <Text style={[shared.muted, { textAlign: "center" }]}>{t.pairCodeNote}</Text>
        </View>
      ) : (
        <Button variant="primary" label={t.makePairCode} busy={busy} onPress={makeCode} style={{ minHeight: 60, marginTop: 16 }} />
      )}
      <Text style={shared.footer}>{t.notReplace115}</Text>
    </ScrollView>
  );
}

function Seg({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.seg, on && styles.segOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
      <Text style={[styles.segText, on && styles.segTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Tab({ icon, label, on, badge, onPress }: { icon: IconName; label: string; on: boolean; badge?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: on }}>
      <View>
        <Icon name={icon} size={24} color={on ? colors.accent : colors.mutedfg} />
        {!!badge && badge > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.tabText, on && { color: colors.accent, fontWeight: "700" }]}>{label}</Text>
    </Pressable>
  );
}

function Empty({ icon, title, hint }: { icon: IconName; title: string; hint: string }) {
  return (
    <View style={[shared.card, styles.solid, styles.empty]}>
      <Icon name={icon} size={36} color={colors.mutedfg} />
      <Text style={[shared.h2, { textAlign: "center" }]}>{title}</Text>
      {!!hint && <Text style={[shared.muted, { textAlign: "center" }]}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  newBar: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: colors.danger, paddingVertical: 12 },
  newBarText: { color: colors.onAccent, fontSize: 18, fontWeight: "700", fontFamily: fonts.bold },
  solid: { backgroundColor: colors.card, borderColor: colors.border },
  viewRow: { flexDirection: "row", gap: 8, marginBottom: 14, padding: 4, borderRadius: 12, backgroundColor: colors.raised },
  seg: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  segOn: { backgroundColor: colors.card },
  segText: { color: colors.mutedfg, fontSize: 16, fontWeight: "600" },
  segTextOn: { color: colors.accent, fontWeight: "700" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardFresh: { borderWidth: 2, borderColor: colors.danger },
  age: { color: colors.fg, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  pName: { color: colors.fg, fontSize: 20, lineHeight: 28, fontWeight: "700", marginTop: 6, fontFamily: fonts.bold },
  need: { color: colors.accent, backgroundColor: colors.accentsoft, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 19, lineHeight: 26, fontFamily: fonts.bold, marginTop: 8, alignSelf: "flex-start" },
  needDanger: { color: colors.onAccent, backgroundColor: colors.danger },
  repeat: { color: colors.danger, fontSize: 17, lineHeight: 24, fontFamily: fonts.bold, marginTop: 4 },
  calls: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  callBtn: { flexGrow: 1, flexBasis: 130 },
  contactStatic: { minHeight: 64, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  contactName: { color: colors.fg, fontSize: 17, fontWeight: "700" },
  pRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12, backgroundColor: colors.card, borderColor: colors.border },
  pRowCalling: { borderWidth: 2, borderColor: colors.danger },
  signalCard: { marginTop: 18, padding: 14, borderRadius: 16, backgroundColor: colors.accent },
  signalTitle: { color: colors.onAccent, fontSize: 18, fontWeight: "700", marginBottom: 10, fontFamily: fonts.bold },
  patternRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 14 },
  bigCode: { color: colors.accent, fontSize: 44, lineHeight: 52, fontWeight: "800", letterSpacing: 6, marginVertical: 10, fontVariant: ["tabular-nums"], fontFamily: fonts.num },
  empty: { alignItems: "center", gap: 8, paddingVertical: 32 },
  tabbar: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card },
  tab: { flex: 1, minHeight: 60, alignItems: "center", justifyContent: "center", gap: 2, paddingVertical: 8 },
  tabText: { color: colors.mutedfg, fontSize: 13, fontFamily: fonts.text },
  badge: { position: "absolute", top: -6, right: -10, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { color: colors.onAccent, fontSize: 12, fontWeight: "700" },
});
