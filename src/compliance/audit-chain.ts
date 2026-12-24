import { createHash } from "node:crypto";
import type { Result } from "../contracts/types.js";
import type { AuditRecord, EnterpriseError } from "../contracts/enterprise-types.js";
import type { PgTxRunner } from "../infra-pg/contract.js";
import type {
  AuditInput,
  ChainVerification,
  ComplianceService,
  ScreeningRequest,
} from "./contract.js";
import { screenCounterparty } from "./screening.js";
import { VelocityLimitTracker } from "./limits.js";

const GENESIS_HASH = "0".repeat(64);

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function computeEntryHash(
  prevHash: string,
  actor: string,
  action: string,
  subjectId: string,
  payloadHash: string,
): string {
  return sha256(`${prevHash}|${actor}|${action}|${subjectId}|${payloadHash}`);
}

export class DefaultComplianceService implements ComplianceService {
  private readonly limits: VelocityLimitTracker;
  private readonly memChain: AuditRecord[] = [];

  constructor(
    private readonly pg?: PgTxRunner,
    defaultVelocityLimitCents = 5_000_000,
  ) {
    this.limits = new VelocityLimitTracker(defaultVelocityLimitCents, pg);
  }

  async screenAndReserveVelocity(
    req: ScreeningRequest,
  ): Promise<Result<{ approved: true }, EnterpriseError>> {
    const screened = screenCounterparty(req.counterpartyName);
    if (!screened.ok) return screened;
    return this.limits.checkAndReserve(req.accountId, req.amountCents);
  }

  async recordAudit(input: AuditInput): Promise<AuditRecord> {
    const payloadHash = sha256(JSON.stringify(input.payload));
    if (!this.pg) {
      const lastMem = this.memChain[this.memChain.length - 1];
      const prevHash = lastMem ? lastMem.entryHash : GENESIS_HASH;
      const entryHash = computeEntryHash(prevHash, input.actor, input.action, input.subjectId, payloadHash);
      const rec: AuditRecord = {
        seq: this.memChain.length + 1,
        actor: input.actor,
        action: input.action,
        subjectId: input.subjectId,
        payloadHash,
        prevHash,
        entryHash,
        recordedAt: new Date().toISOString(),
      };
      this.memChain.push(rec);
      return rec;
    }

    return this.pg.withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('compliance'), hashtext('audit_chain'))");
      const last = await client.query(
        "SELECT entry_hash FROM audit_chain ORDER BY seq DESC LIMIT 1",
      );
      const prevHash = last.rowCount && last.rowCount > 0 ? String(last.rows[0].entry_hash) : GENESIS_HASH;
      const entryHash = computeEntryHash(prevHash, input.actor, input.action, input.subjectId, payloadHash);
      const ins = await client.query(
        `INSERT INTO audit_chain (actor, action, subject_id, payload_hash, prev_hash, entry_hash)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING seq, recorded_at`,
        [input.actor, input.action, input.subjectId, payloadHash, prevHash, entryHash],
      );
      return {
        seq: Number(ins.rows[0].seq),
        actor: input.actor,
        action: input.action,
        subjectId: input.subjectId,
        payloadHash,
        prevHash,
        entryHash,
        recordedAt: new Date(ins.rows[0].recorded_at).toISOString(),
      };
    });
  }

  async listAudit(): Promise<readonly AuditRecord[]> {
    if (!this.pg) return [...this.memChain];
    const rows = await this.pg.query<Record<string, unknown>>(
      "SELECT seq, actor, action, subject_id, payload_hash, prev_hash, entry_hash, recorded_at FROM audit_chain ORDER BY seq ASC",
    );
    return rows.map((r) => ({
      seq: Number(r.seq),
      actor: String(r.actor),
      action: String(r.action),
      subjectId: String(r.subject_id),
      payloadHash: String(r.payload_hash),
      prevHash: String(r.prev_hash),
      entryHash: String(r.entry_hash),
      recordedAt: new Date(String(r.recorded_at)).toISOString(),
    }));
  }

  async verifyAuditChain(): Promise<ChainVerification> {
    const entries = await this.listAudit();
    let expectedPrev = GENESIS_HASH;
    let expectedSeq = 1;
    for (const e of entries) {
      if (e.seq !== expectedSeq) {
        return {
          valid: false,
          checkedEntries: entries.length,
          failureReason: `AUDIT-2 sequence gap: expected seq ${expectedSeq}, got ${e.seq}`,
        };
      }
      if (e.prevHash !== expectedPrev) {
        return { valid: false, checkedEntries: entries.length, failureReason: `prev_hash mismatch at seq ${e.seq}` };
      }
      const recomputed = computeEntryHash(e.prevHash, e.actor, e.action, e.subjectId, e.payloadHash);
      if (recomputed !== e.entryHash) {
        return { valid: false, checkedEntries: entries.length, failureReason: `entry_hash mismatch at seq ${e.seq}` };
      }
      expectedPrev = e.entryHash;
      expectedSeq += 1;
    }
    return { valid: true, checkedEntries: entries.length };
  }
}
