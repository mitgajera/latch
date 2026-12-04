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
  createdAt: Date;
}

type Sql = ReturnType<typeof neon>;
let client: Sql | null = null;
let schemaReady: Promise<unknown> | null = null;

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
      created_at timestamptz not null default now()
    )`.then(() => client!`create index if not exists shields_authority on shields (authority, created_at desc)`);
  await schemaReady;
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
}

export async function insertShield(input: NewShield): Promise<Shield> {
  const sql = await db();
  const rows = (await sql`
    insert into shields (authority, event_id, event_title, event_at, lamports, lock_at, unlock_at, mode)
    values (${input.authority}, ${input.eventId}, ${input.eventTitle}, ${input.eventAt.toISOString()},
            ${input.lamports.toString()}, ${input.lockAt.toISOString()}, ${input.unlockAt.toISOString()}, ${input.mode})
    returning *`) as Row[];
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

export async function recordSignature(id: string, phase: "lock" | "unlock", signature: string, status: ShieldStatus) {
  const sql = await db();
  if (phase === "lock") await sql`update shields set lock_signature = ${signature}, status = ${status}, error = null where id = ${id}`;
  else await sql`update shields set unlock_signature = ${signature}, status = ${status}, error = null where id = ${id}`;
}

export async function recordFailure(id: string, status: ShieldStatus, error: string) {
  const sql = await db();
  await sql`update shields set status = ${status}, error = ${error.slice(0, 300)} where id = ${id}`;
}
