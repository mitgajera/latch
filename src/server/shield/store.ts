import { neon } from "@neondatabase/serverless";

// One row per Event Shield. Each step moves the row forward with a conditional update, so a repeated
// or late callback can never latch or unlatch twice.

export type ShieldStatus = "scheduled" | "locking" | "locked" | "unlocking" | "done" | "failed" | "cancelled";
export type ShieldMode = "auto" | "remind";

export interface Shield {
  id: string;
  authority: string;
  eventId: string;
  eventTitle: string;
  eventAt: Date;
  lamports: bigint;
  lockAt: Date;
  unlockAt: Date;
  mode: ShieldMode;
  status: ShieldStatus;
  lockMessage: string | null;
  unlockMessage: string | null;
  lockSignature: string | null;
  unlockSignature: string | null;
  error: string | null;
  // The SOL the shield's latch locked, recorded when it is sent. The unlock acts only if the latch is
  // still exactly this, so it never closes a latch the user changed or made themselves.
  hedgedLamports: bigint | null;
  // How Latch signs for this wallet: its Privy signer, or the automation key it delegated to.
  signing: "privy" | "delegated";
  // An autopilot send recorded before it went out, so a retry adopts or waits for it instead of sending again.
  pendingSignature: string | null;
  pendingValidHeight: bigint | null;
  createdAt: Date;
}

type Sql = ReturnType<typeof neon>;
let client: Sql | null = null;
let schemaReady: Promise<unknown> | null = null;
let guardSchemaReady: Promise<unknown> | null = null;
let triggerSchemaReady: Promise<unknown> | null = null;
let signingReady: Promise<unknown> | null = null;

export function shieldStoreConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

async function db(): Promise<Sql> {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = neon(url);
  }
  schemaReady ??= client`
    create table if not exists shields (
      id uuid primary key default gen_random_uuid(),
      authority text not null,
      event_id text not null,
      event_title text not null,
      event_at timestamptz not null,
      lamports numeric(20, 0) not null,
      lock_at timestamptz not null,
      unlock_at timestamptz not null,
      mode text not null,
      status text not null default 'scheduled',
      lock_message text,
      unlock_message text,
      lock_signature text,
      unlock_signature text,
      error text,
      hedged_lamports numeric(20, 0),
      created_at timestamptz not null default now()
    )`
    .then(() => client!`create index if not exists shields_authority on shields (authority, created_at desc)`)
    // One shield in flight per wallet, enforced by the database so two quick requests cannot both land.
    .then(
      () => client!`create unique index if not exists shields_one_active on shields (authority)
        where status in ('scheduled', 'locking', 'locked', 'unlocking')`,
    );
  guardSchemaReady ??= client`
    create table if not exists guards (
      authority text primary key,
      enabled boolean not null default true,
      note text,
      last_signature text,
      updated_at timestamptz not null default now()
    )`;
  triggerSchemaReady ??= client`
    create table if not exists triggers (
      id uuid primary key default gen_random_uuid(),
      authority text not null,
      kind text not null,
      level_micro_usd numeric(20, 0) not null,
      threshold_percent integer,
      lamports numeric(20, 0) not null,
      max_hours integer not null,
      status text not null default 'armed',
      hedged_lamports numeric(20, 0),
      locked_at timestamptz,
      lock_signature text,
      unlock_signature text,
      note text,
      attempt integer not null default 0,
      pending_signature text,
      created_at timestamptz not null default now()
    )`.then(
    () => client!`create unique index if not exists triggers_one_active on triggers (authority)
      where status in ('armed', 'locking', 'locked', 'unlocking')`,
  );
  signingReady ??= Promise.all([schemaReady, triggerSchemaReady]).then(() =>
    Promise.all([
      client!`alter table shields add column if not exists signing text not null default 'privy'`,
      client!`alter table triggers add column if not exists signing text not null default 'privy'`,
      client!`alter table shields add column if not exists pending_signature text`,
      client!`alter table shields add column if not exists pending_valid_height numeric(20, 0)`,
      client!`alter table triggers add column if not exists pending_valid_height numeric(20, 0)`,
      client!`alter table triggers add column if not exists released_at timestamptz`,
    ]),
  );
  try {
    await schemaReady;
    await guardSchemaReady;
    await triggerSchemaReady;
    await signingReady;
  } catch (error) {
    schemaReady = null;
    guardSchemaReady = null;
    triggerSchemaReady = null;
    signingReady = null;
    throw error;
  }
  return client;
}

type Row = Record<string, unknown>;

function toShield(row: Row): Shield {
  return {
    id: String(row.id),
    authority: String(row.authority),
    eventId: String(row.event_id),
    eventTitle: String(row.event_title),
    eventAt: new Date(row.event_at as string),
    lamports: BigInt(String(row.lamports)),
    lockAt: new Date(row.lock_at as string),
    unlockAt: new Date(row.unlock_at as string),
    mode: row.mode as ShieldMode,
    status: row.status as ShieldStatus,
    lockMessage: (row.lock_message as string | null) ?? null,
    unlockMessage: (row.unlock_message as string | null) ?? null,
    lockSignature: (row.lock_signature as string | null) ?? null,
    unlockSignature: (row.unlock_signature as string | null) ?? null,
    error: (row.error as string | null) ?? null,
    hedgedLamports: row.hedged_lamports === null || row.hedged_lamports === undefined ? null : BigInt(String(row.hedged_lamports)),
    signing: row.signing === "delegated" ? "delegated" : "privy",
    pendingSignature: (row.pending_signature as string | null) ?? null,
    pendingValidHeight: row.pending_valid_height === null || row.pending_valid_height === undefined ? null : BigInt(String(row.pending_valid_height)),
    createdAt: new Date(row.created_at as string),
  };
}

export interface NewShield {
  authority: string;
  eventId: string;
  eventTitle: string;
  eventAt: Date;
  lamports: bigint;
  lockAt: Date;
  unlockAt: Date;
  mode: ShieldMode;
  signing: "privy" | "delegated";
}

export class ShieldExists extends Error {}

export async function insertShield(input: NewShield): Promise<Shield> {
  const sql = await db();
  const rows = (await sql`
    insert into shields (authority, event_id, event_title, event_at, lamports, lock_at, unlock_at, mode, signing)
    values (${input.authority}, ${input.eventId}, ${input.eventTitle}, ${input.eventAt.toISOString()},
            ${input.lamports.toString()}, ${input.lockAt.toISOString()}, ${input.unlockAt.toISOString()}, ${input.mode}, ${input.signing})
    on conflict do nothing
    returning *`) as Row[];
  if (!rows[0]) throw new ShieldExists();
  return toShield(rows[0]);
}

export async function setMessages(id: string, lockMessage: string, unlockMessage: string): Promise<void> {
  const sql = await db();
  await sql`update shields set lock_message = ${lockMessage}, unlock_message = ${unlockMessage} where id = ${id}`;
}

export async function getShield(id: string): Promise<Shield | null> {
  const sql = await db();
  const rows = (await sql`select * from shields where id = ${id}`) as Row[];
  return rows[0] ? toShield(rows[0]) : null;
}

export async function listShields(authority: string, limit = 20): Promise<Shield[]> {
  const sql = await db();
  const rows = (await sql`select * from shields where authority = ${authority} order by created_at desc limit ${limit}`) as Row[];
  return rows.map(toShield);
}

// Shields that still hold a pending lock or unlock for this wallet.
export async function activeShields(authority: string): Promise<Shield[]> {
  const sql = await db();
  const rows = (await sql`
    select * from shields where authority = ${authority} and status in ('scheduled', 'locking', 'locked', 'unlocking')`) as Row[];
  return rows.map(toShield);
}

// Moves a shield from one status to the next only if it is still in the expected one.
export async function transition(id: string, from: ShieldStatus, to: ShieldStatus): Promise<Shield | null> {
  const sql = await db();
  const rows = (await sql`update shields set status = ${to} where id = ${id} and status = ${from} returning *`) as Row[];
  return rows[0] ? toShield(rows[0]) : null;
}

export async function shieldPending(id: string, signature: string | null, validHeight: bigint | null) {
  const sql = await db();
  await sql`update shields set pending_signature = ${signature}, pending_valid_height = ${validHeight?.toString() ?? null} where id = ${id}`;
}

export async function recordLock(id: string, signature: string, hedgedLamports: bigint) {
  const sql = await db();
  await sql`update shields set lock_signature = ${signature}, hedged_lamports = ${hedgedLamports.toString()}, status = 'locked', error = null
    where id = ${id}`;
}

export async function recordSignature(id: string, phase: "lock" | "unlock", signature: string, status: ShieldStatus) {
  const sql = await db();
  if (phase === "lock") await sql`update shields set lock_signature = ${signature}, status = ${status}, error = null where id = ${id}`;
  else await sql`update shields set unlock_signature = ${signature}, status = ${status}, error = null where id = ${id}`;
}

export async function recordFailure(id: string, status: ShieldStatus, error: string) {
  const sql = await db();
  await sql`update shields set status = ${status}, error = ${error.slice(0, 300)} where id = ${id}`;
}

// Earnings guard: one row per wallet that asked Latch to unlatch it if latched SOL keeps paying.
export interface Guard {
  authority: string;
  enabled: boolean;
  note: string | null;
  lastSignature: string | null;
  updatedAt: Date;
}

function toGuard(row: Row): Guard {
  return {
    authority: String(row.authority),
    enabled: Boolean(row.enabled),
    note: (row.note as string | null) ?? null,
    lastSignature: (row.last_signature as string | null) ?? null,
    updatedAt: new Date(row.updated_at as string),
  };
}

export async function getGuard(authority: string): Promise<Guard | null> {
  const sql = await db();
  const rows = (await sql`select * from guards where authority = ${authority}`) as Row[];
  return rows[0] ? toGuard(rows[0]) : null;
}

export async function setGuard(authority: string, enabled: boolean): Promise<Guard> {
  const sql = await db();
  const rows = (await sql`
    insert into guards (authority, enabled, note, updated_at) values (${authority}, ${enabled}, null, now())
    on conflict (authority) do update set enabled = ${enabled}, note = null, updated_at = now()
    returning *`) as Row[];
  return toGuard(rows[0]);
}

export async function enabledGuards(limit = 200): Promise<Guard[]> {
  const sql = await db();
  const rows = (await sql`select * from guards where enabled order by updated_at limit ${limit}`) as Row[];
  return rows.map(toGuard);
}

// Turns a guard off after it acted (or could not), so it never unlatches the same wallet twice.
export async function guardActed(authority: string, note: string, signature: string | null) {
  const sql = await db();
  await sql`update guards set enabled = false, note = ${note}, last_signature = ${signature}, updated_at = now()
    where authority = ${authority} and enabled`;
}

// Moves a guard to the back of the queue, so every enabled wallet gets its turn across runs.
export async function touchGuard(authority: string) {
  const sql = await db();
  await sql`update guards set updated_at = now() where authority = ${authority} and enabled`;
}

// Odds Shield and Price Shield: one row per trigger, one active per wallet.
export type TriggerStatus = "armed" | "locking" | "locked" | "unlocking" | "done" | "failed" | "cancelled";

export interface TriggerRow {
  id: string;
  authority: string;
  kind: "odds" | "price" | "earn";
  levelMicroUsd: bigint;
  thresholdPercent: number | null;
  lamports: bigint;
  maxHours: number;
  status: TriggerStatus;
  hedgedLamports: bigint | null;
  lockedAt: Date | null;
  lockSignature: string | null;
  unlockSignature: string | null;
  note: string | null;
  // Send attempts so far; each attempt signs under its own Privy key.
  attempt: number;
  // The last transaction sent and not yet known to have landed or failed.
  pendingSignature: string | null;
  pendingValidHeight: bigint | null;
  signing: "privy" | "delegated";
  releasedAt: Date | null;
  createdAt: Date;
}

const big = (v: unknown) => (v === null || v === undefined ? null : BigInt(String(v)));

function toTrigger(row: Row): TriggerRow {
  return {
    id: String(row.id),
    authority: String(row.authority),
    kind: row.kind as "odds" | "price" | "earn",
    levelMicroUsd: BigInt(String(row.level_micro_usd)),
    thresholdPercent: row.threshold_percent === null ? null : Number(row.threshold_percent),
    lamports: BigInt(String(row.lamports)),
    maxHours: Number(row.max_hours),
    status: row.status as TriggerStatus,
    hedgedLamports: big(row.hedged_lamports),
    lockedAt: row.locked_at ? new Date(row.locked_at as string) : null,
    lockSignature: (row.lock_signature as string | null) ?? null,
    unlockSignature: (row.unlock_signature as string | null) ?? null,
    note: (row.note as string | null) ?? null,
    attempt: Number(row.attempt ?? 0),
    pendingSignature: (row.pending_signature as string | null) ?? null,
    pendingValidHeight: row.pending_valid_height === null || row.pending_valid_height === undefined ? null : BigInt(String(row.pending_valid_height)),
    signing: row.signing === "delegated" ? "delegated" : "privy",
    releasedAt: row.released_at ? new Date(row.released_at as string) : null,
    createdAt: new Date(row.created_at as string),
  };
}

export interface NewTrigger {
  authority: string;
  kind: "odds" | "price" | "earn";
  levelMicroUsd: bigint;
  thresholdPercent: number | null;
  lamports: bigint;
  maxHours: number;
  signing: "privy" | "delegated";
}

export class TriggerExists extends Error {}

export async function insertTrigger(input: NewTrigger): Promise<TriggerRow> {
  const sql = await db();
  const rows = (await sql`
    insert into triggers (authority, kind, level_micro_usd, threshold_percent, lamports, max_hours, signing)
    values (${input.authority}, ${input.kind}, ${input.levelMicroUsd.toString()}, ${input.thresholdPercent},
            ${input.lamports.toString()}, ${input.maxHours}, ${input.signing})
    on conflict do nothing
    returning *`) as Row[];
  if (!rows[0]) throw new TriggerExists();
  return toTrigger(rows[0]);
}

export async function listTriggers(authority: string, limit = 10): Promise<TriggerRow[]> {
  const sql = await db();
  const rows = (await sql`select * from triggers where authority = ${authority} order by created_at desc limit ${limit}`) as Row[];
  return rows.map(toTrigger);
}

export async function getTrigger(id: string): Promise<TriggerRow | null> {
  const sql = await db();
  const rows = (await sql`select * from triggers where id = ${id}`) as Row[];
  return rows[0] ? toTrigger(rows[0]) : null;
}

// Armed or latched triggers for the five-minute check, oldest first.
export async function workingTriggers(limit = 100): Promise<TriggerRow[]> {
  const sql = await db();
  const rows = (await sql`select * from triggers where status in ('armed', 'locked', 'locking', 'unlocking')
    order by created_at limit ${limit}`) as Row[];
  return rows.map(toTrigger);
}

export async function activeTriggers(authority: string): Promise<TriggerRow[]> {
  const sql = await db();
  const rows = (await sql`select * from triggers where authority = ${authority}
    and status in ('armed', 'locking', 'locked', 'unlocking')`) as Row[];
  return rows.map(toTrigger);
}

export async function moveTrigger(id: string, from: TriggerStatus, to: TriggerStatus): Promise<TriggerRow | null> {
  const sql = await db();
  const rows = (await sql`update triggers set status = ${to} where id = ${id} and status = ${from} returning *`) as Row[];
  return rows[0] ? toTrigger(rows[0]) : null;
}

// Records a send before waiting on it, so a later check can tell a late landing from a user's own latch.
export async function triggerSent(id: string, attempt: number, signature: string, validHeight: bigint | null = null) {
  const sql = await db();
  await sql`update triggers set attempt = ${attempt}, pending_signature = ${signature},
    pending_valid_height = ${validHeight?.toString() ?? null} where id = ${id}`;
}

export async function triggerLocked(id: string, signature: string | null, hedgedLamports: bigint) {
  const sql = await db();
  await sql`update triggers set status = 'locked', lock_signature = ${signature}, hedged_lamports = ${hedgedLamports.toString()},
    locked_at = now(), note = null, pending_signature = null where id = ${id} and status = 'locking'`;
}

export async function triggerEnded(id: string, status: TriggerStatus, note: string | null, unlockSignature: string | null = null) {
  const sql = await db();
  await sql`update triggers set status = ${status}, note = ${note}, unlock_signature = coalesce(${unlockSignature}, unlock_signature),
    pending_signature = null, released_at = case when locked_at is not null then now() else released_at end
    where id = ${id} and status in ('locking', 'unlocking')`;
}
