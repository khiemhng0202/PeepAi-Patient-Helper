import jwt, { type SignOptions } from "jsonwebtoken";
import { randomInt, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Role } from "@peep/types";

export interface AuthUser {
  userId: string;
  role: Role;
}

/** A stored account. Staff/demo use MOCK_USERS; caregivers register with a phone. */
export interface Account {
  userId: string;
  role: Role;
  displayName: string;
  phone?: string; // normalized; caregivers only
  passwordHash?: string; // caregivers only
}

// Mock staff + demo accounts (v1). Real VNPT login arrives via PartnerAuthAdapter later.
export const MOCK_USERS: Record<string, { password: string; user: AuthUser }> = {
  nurse1: { password: "pw", user: { userId: "u-nurse1", role: "nurse" } },
  doc1: { password: "pw", user: { userId: "u-doc1", role: "doctor" } },
  disp1: { password: "pw", user: { userId: "u-disp1", role: "dispatcher" } },
  care1: { password: "pw", user: { userId: "u-care1", role: "family_caregiver" } },
  pat1: { password: "pw", user: { userId: "u-pat1", role: "patient" } },
};

/** VN phone: 0901234567 and +84901234567 are the same number. */
export function normalizePhone(raw: string): string {
  const d = (raw ?? "").replace(/[^0-9+]/g, "");
  if (d.startsWith("+84")) return "0" + d.slice(3);
  if (d.startsWith("84") && d.length >= 11) return "0" + d.slice(2);
  return d;
}

const SCRYPT_LEN = 64;

/** scrypt with a random salt, stored as `salt:hash` hex. Never log the input. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT_LEN);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const got = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** A one-time 6-digit pairing code. */
export function sixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function signToken(user: AuthUser, secret: string, expiresIn: SignOptions["expiresIn"]): string {
  return jwt.sign({ sub: user.userId, role: user.role }, secret, { expiresIn });
}

export function verify(token: string, secret: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, secret) as { sub: string; role: Role };
    return { userId: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}

/** The live alert socket is staff-only; the dashboard sends its token on connect. */
export function socketStaffAllowed(token: string | undefined, secret: string): boolean {
  const u = token ? verify(token, secret) : null;
  return !!u && (u.role === "dispatcher" || u.role === "nurse" || u.role === "doctor");
}

/** Fixed-window limiter keyed by phone and IP. In-memory; resets on restart. */
export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private max: number;
  private windowMs: number;
  private now: () => number;
  constructor(max = 5, windowMs = 15 * 60_000, now: () => number = Date.now) {
    this.max = max;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** True if the key is currently allowed another attempt. */
  allow(key: string): boolean {
    const e = this.hits.get(key);
    const t = this.now();
    if (!e || t > e.resetAt) return true;
    return e.count < this.max;
  }

  fail(key: string): void {
    const t = this.now();
    const e = this.hits.get(key);
    if (!e || t > e.resetAt) this.hits.set(key, { count: 1, resetAt: t + this.windowMs });
    else e.count += 1;
  }

  reset(key: string): void {
    this.hits.delete(key);
  }
}
