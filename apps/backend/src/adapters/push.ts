import { createECDH, createPrivateKey, sign, type KeyObject } from "node:crypto";
import type { Role } from "@peep/types";
import type { AlertEvent, Notifier, Repository } from "../domain/ports.ts";

/**
 * Web Push to caregivers whose app is closed. The message is EMPTY on purpose: it travels
 * through Google, Apple or Mozilla, so it says only "open PEEP", never who is calling.
 * An empty message needs no encryption, only a signed header (RFC 8292), so no library.
 * Subscriptions live in memory like everything else and are sent again when the app opens.
 */
export interface VapidKeys {
  publicKey: string;
  key: KeyObject;
}

const b64 = (b: Buffer) => b.toString("base64url");

/** From PEEP_VAPID_KEY (32 bytes, base64url), or a fresh pair for this run. */
export function vapidKeys(secret?: string): VapidKeys {
  const ecdh = createECDH("prime256v1");
  if (secret) ecdh.setPrivateKey(Buffer.from(secret, "base64url"));
  else ecdh.generateKeys();
  const pub = ecdh.getPublicKey();
  const d = b64(Buffer.concat([Buffer.alloc(32), ecdh.getPrivateKey()]).subarray(-32));
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d, x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33, 65)) } });
  return { publicKey: b64(pub), key };
}

// The server posts to an address the phone gives it: only the browsers' own push services.
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export function isPushEndpoint(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 1024) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.port && !u.username && HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

const RING = new Set<AlertEvent["type"]>(["alert_created", "alert_realerted"]);
const MAX_PER_USER = 5;

export class PushNotifier implements Notifier {
  readonly publicKey: string;
  private subs = new Map<string, string>(); // endpoint -> userId
  private repo: Repository;
  private next: Notifier;
  private keys: VapidKeys;
  private contact: string;
  private post: typeof fetch;

  constructor(d: { repo: Repository; next: Notifier; keys?: VapidKeys; contact?: string; post?: typeof fetch }) {
    this.repo = d.repo;
    this.next = d.next;
    this.keys = d.keys ?? vapidKeys();
    this.publicKey = this.keys.publicKey;
    this.contact = d.contact ?? "mailto:peep@example.com";
    this.post = d.post ?? fetch;
  }

  add(userId: string, endpoint: string): void {
    this.subs.delete(endpoint); // a phone belongs to whoever signed in last
    this.subs.set(endpoint, userId);
    const mine = this.of(userId);
    for (const old of mine.slice(0, Math.max(0, mine.length - MAX_PER_USER))) this.subs.delete(old);
  }
  remove(userId: string, endpoint: string): void {
    if (this.subs.get(endpoint) === userId) this.subs.delete(endpoint);
  }
  of(userId: string): string[] {
    return [...this.subs].filter(([, u]) => u === userId).map(([e]) => e);
  }

  notify(role: Role, patientId: string, event: AlertEvent): void {
    this.next.notify(role, patientId, event);
    if (role !== "family_caregiver" || !RING.has(event.type)) return;
    for (const id of this.repo.getPatient(patientId)?.caregiverIds ?? []) void this.ring(id);
  }

  /** Ring every phone of this person. Returns how many push services accepted it. Never throws. */
  async ring(userId: string): Promise<number> {
    const sent = await Promise.all(this.of(userId).map((e) => this.send(e)));
    return sent.filter(Boolean).length;
  }

  private async send(endpoint: string): Promise<boolean> {
    try {
      const part = (o: unknown) => b64(Buffer.from(JSON.stringify(o)));
      const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: this.contact })}`;
      const mark = b64(sign("sha256", Buffer.from(head), { key: this.keys.key, dsaEncoding: "ieee-p1363" }));
      const res = await this.post(endpoint, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: { authorization: `vapid t=${head}.${mark}, k=${this.publicKey}`, ttl: "300", urgency: "high" },
      });
      if (res.status === 404 || res.status === 410) this.subs.delete(endpoint); // the phone took it back
      if (!res.ok) console.warn(`[push] ${new URL(endpoint).hostname} answered ${res.status}`);
      return res.ok;
    } catch (e) {
      console.warn(`[push] failed: ${e instanceof Error ? e.message : "unknown"}`);
      return false;
    }
  }
}
