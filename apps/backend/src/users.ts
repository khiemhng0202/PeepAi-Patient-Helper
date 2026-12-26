import type { Role } from "@peep/types";

// No Node imports here: the browser sandbox uses this file too.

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
