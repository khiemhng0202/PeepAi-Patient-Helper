import jwt from "jsonwebtoken";
import type { Role } from "@peep/types";

export interface AuthUser {
  userId: string;
  role: Role;
}

// Mock accounts (v1). Real VNPT login arrives via PartnerAuthAdapter later.
export const MOCK_USERS: Record<string, { password: string; user: AuthUser }> = {
  nurse1: { password: "pw", user: { userId: "u-nurse1", role: "nurse" } },
  doc1: { password: "pw", user: { userId: "u-doc1", role: "doctor" } },
  disp1: { password: "pw", user: { userId: "u-disp1", role: "dispatcher" } },
  care1: { password: "pw", user: { userId: "u-care1", role: "family_caregiver" } },
  pat1: { password: "pw", user: { userId: "u-pat1", role: "patient" } },
};

export function login(username: string, password: string, secret: string): { token: string; user: AuthUser } | null {
  const entry = MOCK_USERS[username];
  if (!entry || entry.password !== password) return null;
  const token = jwt.sign({ sub: entry.user.userId, role: entry.user.role }, secret, { expiresIn: "12h" });
  return { token, user: entry.user };
}

export function verify(token: string, secret: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, secret) as { sub: string; role: Role };
    return { userId: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
