import type { PrismaClient } from '@prisma/client';
import {
  GENESIS_HASH,
  computeAuditLogHash,
  computeConsentEventHash,
} from '../crypto.ts';

export interface ChainVerificationResult {
  valid: boolean;
  checkedRecords: number;
  brokenAtSequence: number | null;
  brokenEventId: string | null;
  reason: string | null;
  verifiedAt: string;
  disclaimer: string;
}

const TAMPER_DISCLAIMER =
  'Hash chaining provides tamper evidence (detects edits to stored records), not absolute immutability against an attacker who controls the entire database and signing pipeline.';

export async function verifyConsentHashChain(
  prisma: PrismaClient,
  simulatedTamperSequence?: number
): Promise<ChainVerificationResult> {
  const events = await prisma.consentHistoryEvent.findMany({
    orderBy: { sequence: 'asc' },
  });

  let expectedPreviousHash = GENESIS_HASH;
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (ev.previousHash !== expectedPreviousHash) {
      return {
        valid: false,
        checkedRecords: i + 1,
        brokenAtSequence: ev.sequence,
        brokenEventId: ev.eventId,
        reason: `Previous hash mismatch at sequence ${ev.sequence}. Chain link broken.`,
        verifiedAt: new Date().toISOString(),
        disclaimer: TAMPER_DISCLAIMER,
      };
    }

    // Optional in-memory simulation lets administrators observe tamper detection without corrupting the live database
    const effectiveNewState =
      simulatedTamperSequence === ev.sequence
        ? ev.newState === 'GRANTED'
          ? 'WITHDRAWN'
          : 'GRANTED'
        : ev.newState;

    const recomputed = computeConsentEventHash({
      sequence: ev.sequence,
      eventId: ev.eventId,
      userId: ev.userId,
      dataField: ev.dataField,
      purposeKey: ev.purposeKey,
      previousState: ev.previousState,
      newState: effectiveNewState,
      actorId: ev.actorId,
      timestamp: ev.timestamp.toISOString(),
      previousHash: ev.previousHash,
    });

    if (recomputed !== ev.currentHash) {
      return {
        valid: false,
        checkedRecords: i + 1,
        brokenAtSequence: ev.sequence,
        brokenEventId: ev.eventId,
        reason:
          simulatedTamperSequence === ev.sequence
            ? `Simulated mutation detected at sequence ${ev.sequence}: altered newState ("${ev.newState}" -> "${effectiveNewState}") invalidates SHA-256 digest.`
            : `SHA-256 digest mismatch at sequence ${ev.sequence}. Record content appears modified.`,
        verifiedAt: new Date().toISOString(),
        disclaimer: TAMPER_DISCLAIMER,
      };
    }

    expectedPreviousHash = ev.currentHash;
  }

  return {
    valid: true,
    checkedRecords: events.length,
    brokenAtSequence: null,
    brokenEventId: null,
    reason: null,
    verifiedAt: new Date().toISOString(),
    disclaimer: TAMPER_DISCLAIMER,
  };
}

export async function verifyGlobalAuditHashChain(
  prisma: PrismaClient,
  simulatedTamperSequence?: number
): Promise<ChainVerificationResult> {
  const logs = await prisma.auditLog.findMany({
    orderBy: { sequence: 'asc' },
  });

  let expectedPreviousHash = GENESIS_HASH;
  for (let i = 0; i < logs.length; i += 1) {
    const log = logs[i];
    if (log.previousHash !== expectedPreviousHash) {
      return {
        valid: false,
        checkedRecords: i + 1,
        brokenAtSequence: log.sequence,
        brokenEventId: log.eventId,
        reason: `Previous hash link mismatch at sequence ${log.sequence}.`,
        verifiedAt: new Date().toISOString(),
        disclaimer: TAMPER_DISCLAIMER,
      };
    }

    const effectiveSummary =
      simulatedTamperSequence === log.sequence
        ? `${log.summary} [modified]`
        : log.summary;

    const recomputed = computeAuditLogHash({
      sequence: log.sequence,
      eventId: log.eventId,
      category: log.category,
      action: log.action,
      actorId: log.actorId,
      actorRole: log.actorRole,
      targetUserId: log.targetUserId,
      summary: effectiveSummary,
      metadataJson: log.metadataJson,
      timestamp: log.timestamp.toISOString(),
      previousHash: log.previousHash,
    });

    if (recomputed !== log.currentHash) {
      return {
        valid: false,
        checkedRecords: i + 1,
        brokenAtSequence: log.sequence,
        brokenEventId: log.eventId,
        reason:
          simulatedTamperSequence === log.sequence
            ? `Simulated summary alteration detected at sequence ${log.sequence}: recomputed SHA-256 digest does not match stored hash.`
            : `SHA-256 digest mismatch at sequence ${log.sequence}. Audit entry appears modified.`,
        verifiedAt: new Date().toISOString(),
        disclaimer: TAMPER_DISCLAIMER,
      };
    }

    expectedPreviousHash = log.currentHash;
  }

  return {
    valid: true,
    checkedRecords: logs.length,
    brokenAtSequence: null,
    brokenEventId: null,
    reason: null,
    verifiedAt: new Date().toISOString(),
    disclaimer: TAMPER_DISCLAIMER,
  };
}
