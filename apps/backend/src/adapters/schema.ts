// Drizzle schema for the Postgres store (D11). Declarative in v1: the server
// runs on the in-memory repository, so this is not exercised until a Postgres
// instance and a PgRepository are wired. It documents the persisted data model.
import { boolean, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const patients = pgTable("patients", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  dependencyLevel: text("dependency_level").notNull(), // high | standard
  locationType: text("location_type").notNull(), // ward | home
  involuntaryJawActivity: boolean("involuntary_jaw_activity").notNull(),
  hospitalId: text("hospital_id").notNull(),
  helpPatternId: text("help_pattern_id").notNull(),
  cancelPatternId: text("cancel_pattern_id").notNull(),
  profile: jsonb("profile").notNull(), // full PatientProfile
});

export const alerts = pgTable("alerts", {
  id: text("id").primaryKey(),
  patientId: text("patient_id").notNull(),
  status: text("status").notNull(),
  repeatCount: integer("repeat_count").notNull().default(0),
  createdAt: timestamp("created_at", { mode: "date" }).notNull(),
  provisionalUntil: timestamp("provisional_until", { mode: "date" }).notNull(),
  acknowledgedByUserId: text("acknowledged_by_user_id"),
  outcome: text("outcome"),
  notified: jsonb("notified").notNull(), // Role[]
});

export const auditLog = pgTable("audit_log", {
  id: text("id").primaryKey(),
  actorUserId: text("actor_user_id").notNull(),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  at: timestamp("at", { mode: "date" }).notNull(),
  meta: jsonb("meta"),
});
