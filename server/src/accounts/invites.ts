import { randomBytes } from "node:crypto";
import type pg from "pg";
import { hashToken } from "../security/secrets.ts";

// 32 signes sans I, O, 0 ni 1, faciles à recopier : 80 bits sur 16 signes.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const normalizeCode = (code: string) => code.replace(/[\s-]/g, "").toUpperCase();
export const hashCode = (code: string) => hashToken(normalizeCode(code));

export async function createInvite(pool: pg.Pool, { days }: { days: number }, now: Date) {
  const raw = Array.from(randomBytes(16), (byte) => ALPHABET[byte % 32]).join("");
  const code = raw.match(/.{4}/g)!.join("-");
  const { rows } = await pool.query(
    "INSERT INTO invites (code_hash, created_at, expires_at) VALUES ($1, $2, $3) RETURNING id",
    [hashCode(code), now, new Date(now.getTime() + days * 86_400_000)],
  );
  return { id: rows[0].id as number, code };
}

export interface InviteRow {
  id: number;
  created_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  used_at: Date | null;
  used_by: number | null;
}

export async function listInvites(pool: pg.Pool): Promise<InviteRow[]> {
  return (await pool.query(
    "SELECT id, created_at, expires_at, revoked_at, used_at, used_by FROM invites ORDER BY id")).rows;
}

export async function revokeInvite(pool: pg.Pool, id: number, now: Date): Promise<boolean> {
  const result = await pool.query("UPDATE invites SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL", [id, now]);
  return result.rowCount === 1;
}
