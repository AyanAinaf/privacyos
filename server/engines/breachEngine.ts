import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { appendAuditLog } from '../seedData.ts';

const SENSITIVE_FIELDS = new Set(['email', 'phone', 'location', 'ipAddress', 'marketingEmail', 'passwordHash']);
const BULK_EXPORT_THRESHOLD = 2;

export interface AccessEvaluationInput {
  actorId: string;
  actorRole: string;
  endpoint: string;
  targetTable: 'users' | 'user_profiles' | 'user_activity_records' | 'login_history';
  requestedFields: string[];
  eventType: 'BULK_EXPORT' | 'DATABASE_ACCESS' | 'UNAUTHORIZED_FIELD_ACCESS' | 'REPEATED_ACCESS';
  maxRows?: number;
}

export async function evaluateDatabaseAccessEvent(
  prisma: PrismaClient,
  input: AccessEvaluationInput
) {
  // Query actual synthetic records from the database so affectedUserIds and exposedFields are NEVER invented
  const users = await prisma.user.findMany({
    where: { role: 'USER' },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      location: true,
      isAnonymized: true,
      profile: {
        select: {
          marketingEmail: true,
          city: true,
          country: true,
        },
      },
    },
    take: Math.max(1, Math.min(input.maxRows ?? 10, 25)),
    orderBy: { id: 'asc' },
  });

  // Derive actually populated exposed fields strictly from the queried database records
  const exposedFieldsSet = new Set<string>();
  const affectedUserIds: string[] = [];

  for (const u of users) {
    let userHadRequestedField = false;
    for (const field of input.requestedFields) {
      if (field === 'email' && u.email && !u.isAnonymized) {
        exposedFieldsSet.add('email');
        userHadRequestedField = true;
      } else if (field === 'phone' && u.phone) {
        exposedFieldsSet.add('phone');
        userHadRequestedField = true;
      } else if (field === 'location' && u.location) {
        exposedFieldsSet.add('location');
        userHadRequestedField = true;
      } else if (field === 'name' && u.name && !u.isAnonymized) {
        exposedFieldsSet.add('name');
        userHadRequestedField = true;
      } else if (field === 'marketingEmail' && u.profile?.marketingEmail) {
        exposedFieldsSet.add('marketingEmail');
        userHadRequestedField = true;
      } else if (field === 'passwordHash') {
        exposedFieldsSet.add('passwordHash (blocked)');
        userHadRequestedField = true;
      } else if (field === 'ipAddress' && !u.isAnonymized) {
        exposedFieldsSet.add('ipAddress');
        userHadRequestedField = true;
      }
    }
    if (userHadRequestedField) {
      affectedUserIds.push(u.id);
    }
  }

  const exposedFields = Array.from(exposedFieldsSet);
  const recordCount = affectedUserIds.length;
  const unauthorizedFields = input.requestedFields.filter((f) => SENSITIVE_FIELDS.has(f));

  // Count recent access attempts from the same actor (last 5 minutes)
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
  const recentAttempts = await prisma.securityEvent.count({
    where: {
      actorId: input.actorId,
      createdAt: { gte: fiveMinutesAgo },
    },
  });

  // Rule-based anomaly detection
  const reasons: string[] = [];
  let detectionRule = 'NORMAL_SCOPED_ACCESS';
  let severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' = 'LOW';

  if (input.requestedFields.includes('passwordHash')) {
    reasons.push('Attempted read on restricted credential column (passwordHash).');
    detectionRule = 'RESTRICTED_CREDENTIAL_FIELD';
    severity = 'CRITICAL';
  }
  if (input.eventType === 'BULK_EXPORT' && recordCount >= BULK_EXPORT_THRESHOLD) {
    reasons.push(
      `Bulk export volume (${recordCount} user records) exceeded threshold (${BULK_EXPORT_THRESHOLD}).`
    );
    detectionRule = detectionRule === 'NORMAL_SCOPED_ACCESS' ? 'BULK_EXPORT_THRESHOLD' : detectionRule;
    severity = severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH';
  }
  if (unauthorizedFields.length > 0 && input.actorRole !== 'ADMIN_AUTHORIZED') {
    reasons.push(
      `Unauthorized request for sensitive personal field(s): ${unauthorizedFields.join(', ')}.`
    );
    detectionRule =
      input.eventType === 'BULK_EXPORT' ? 'UNAUTHORIZED_BULK_PII_EXPORT' : 'UNAUTHORIZED_FIELD_ACCESS';
    severity = unauthorizedFields.length >= 2 || recordCount >= 2 ? 'CRITICAL' : 'HIGH';
  }
  if (recentAttempts >= 3) {
    reasons.push(`Repeated rapid access detected (${recentAttempts + 1} requests within 5 minutes).`);
    if (severity === 'LOW') {
      severity = 'MEDIUM';
      detectionRule = 'REPEATED_ACCESS_RATE_LIMIT';
    }
  }

  const isAnomaly = reasons.length > 0;
  const outcome: 'ALLOWED' | 'BLOCKED' = isAnomaly ? 'BLOCKED' : 'ALLOWED';
  const eventId = `sec_${crypto.randomBytes(4).toString('hex')}`;

  const securityEvent = await prisma.securityEvent.create({
    data: {
      eventId,
      eventType: input.eventType,
      actorId: input.actorId,
      endpoint: input.endpoint,
      targetTable: input.targetTable,
      requestedFieldsJson: JSON.stringify(input.requestedFields),
      recordCount,
      affectedUserIdsJson: JSON.stringify(affectedUserIds),
      outcome,
      severity,
      detectionRule,
      details: isAnomaly
        ? reasons.join(' ')
        : `Authorized read of ${recordCount} record(s) with non-restricted fields.`,
    },
  });

  let incident = null;
  if (isAnomaly) {
    const incidentId = `inc_${new Date().getFullYear()}_${crypto.randomBytes(3).toString('hex')}`;
    incident = await prisma.breachIncident.create({
      data: {
        incidentId,
        securityEventId: securityEvent.id,
        severity: severity === 'LOW' ? 'MEDIUM' : severity,
        suspiciousActivityType:
          input.eventType === 'BULK_EXPORT'
            ? 'Unauthorized Bulk Personal Data Export'
            : input.eventType === 'UNAUTHORIZED_FIELD_ACCESS'
            ? 'Unauthorized Sensitive Field Access'
            : input.eventType === 'REPEATED_ACCESS'
            ? 'Repeated Anomalous Access Attempts'
            : 'Anomalous Database Query',
        affectedUserIdsJson: JSON.stringify(affectedUserIds),
        exposedFieldsJson: JSON.stringify(exposedFields),
        affectedUserCount: affectedUserIds.length,
        detectionReason: reasons.join(' '),
        mitigationStatus: 'CONTAINED',
        actionTaken:
          'Export payload blocked at governance gateway prior to egress. Session flagged and incident escalated to administrator.',
        notes: `Derived directly from live ${input.targetTable} records. Zero external bytes transmitted.`,
      },
    });

    await appendAuditLog(prisma, {
      category: 'SECURITY',
      action: 'BREACH_ATTEMPT_BLOCKED',
      actorId: input.actorId,
      actorRole: input.actorRole,
      targetUserId: affectedUserIds.length === 1 ? affectedUserIds[0] : null,
      summary: `Blocked ${incident.suspiciousActivityType} affecting ${affectedUserIds.length} user(s); created incident ${incidentId}`,
      metadata: {
        incidentId,
        securityEventId: eventId,
        severity: incident.severity,
        detectionRule,
        affectedUserIds,
        exposedFields,
      },
    });
  } else {
    await appendAuditLog(prisma, {
      category: 'SECURITY',
      action: 'DATABASE_ACCESS_ALLOWED',
      actorId: input.actorId,
      actorRole: input.actorRole,
      summary: `Permitted routine ${input.targetTable} read for ${recordCount} record(s)`,
      metadata: { securityEventId: eventId, fields: input.requestedFields },
    });
  }

  return {
    outcome,
    blocked: outcome === 'BLOCKED',
    securityEvent,
    incident,
    affectedUserIds,
    exposedFields,
    reasons,
    report: incident ? buildIncidentReport(incident, securityEvent) : null,
  };
}

export interface IncidentReportBundle {
  incidentId: string;
  generatedAt: string;
  plainLanguageNotification: {
    subject: string;
    audience: string;
    summary: string;
    dataInvolved: string;
    whatWeDid: string;
    recommendedActions: string[];
  };
  regulatoryReportDraft: {
    documentType: string;
    disclaimer: string;
    incidentId: string;
    detectedAt: string;
    severity: string;
    mitigationStatus: string;
    suspiciousActivityType: string;
    detectionRule: string;
    endpointTargeted: string;
    targetTable: string;
    affectedUserCount: number;
    affectedUserIds: string[];
    exposedOrTargetedFields: string[];
    egressStatus: string;
    detectionReason: string;
    actionTaken: string;
    investigationNotes: string;
    integrityHash: string;
  };
}

export function buildIncidentReport(
  incident: {
    incidentId: string;
    severity: string;
    suspiciousActivityType: string;
    affectedUserIdsJson: string;
    exposedFieldsJson: string;
    affectedUserCount: number;
    detectionReason: string;
    mitigationStatus: string;
    actionTaken: string;
    notes: string;
    detectedAt: Date;
  },
  securityEvent?: {
    endpoint: string;
    targetTable: string;
    detectionRule: string;
    outcome: string;
  } | null
): IncidentReportBundle {
  const affectedUserIds = JSON.parse(incident.affectedUserIdsJson || '[]') as string[];
  const exposedFields = JSON.parse(incident.exposedFieldsJson || '[]') as string[];
  const fieldsText = exposedFields.length > 0 ? exposedFields.join(', ') : 'none confirmed';
  const generatedAt = new Date().toISOString();
  const isBlocked = (securityEvent?.outcome ?? 'BLOCKED') === 'BLOCKED';

  const regulatoryBody = {
    documentType: 'Structured Regulatory Incident Report Draft',
    disclaimer:
      'Technical demonstration draft generated from live database records. Review with legal counsel before any external regulatory submission.',
    incidentId: incident.incidentId,
    detectedAt: incident.detectedAt.toISOString(),
    severity: incident.severity,
    mitigationStatus: incident.mitigationStatus,
    suspiciousActivityType: incident.suspiciousActivityType,
    detectionRule: securityEvent?.detectionRule ?? 'RULE_ENGINE_ANOMALY',
    endpointTargeted: securityEvent?.endpoint ?? 'unknown',
    targetTable: securityEvent?.targetTable ?? 'unknown',
    affectedUserCount: incident.affectedUserCount,
    affectedUserIds,
    exposedOrTargetedFields: exposedFields,
    egressStatus: isBlocked
      ? 'BLOCKED_BEFORE_EGRESS (0 bytes transmitted externally)'
      : 'ALLOWED_LOGGED',
    detectionReason: incident.detectionReason,
    actionTaken: incident.actionTaken,
    investigationNotes: incident.notes,
  };

  const integrityHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(regulatoryBody))
    .digest('hex');

  return {
    incidentId: incident.incidentId,
    generatedAt,
    plainLanguageNotification: {
      subject: `Security Notice: Suspicious data export attempt blocked (${incident.incidentId})`,
      audience: `${incident.affectedUserCount} potentially affected account(s)`,
      summary: `On ${incident.detectedAt.toUTCString()}, PrivacyOS detected and blocked an unusual attempt to access account records (${incident.suspiciousActivityType}).`,
      dataInvolved: `The blocked request attempted to read these fields: ${fieldsText}.`,
      whatWeDid: isBlocked
        ? 'Our automated security gateway stopped the export before any data left the system, flagged the actor session, and alerted the Privacy Officer.'
        : 'Our monitoring system logged the activity and opened an investigation ticket.',
      recommendedActions: [
        'Review recent account sign-in activity inside your Privacy Portal.',
        'Confirm your consent preferences reflect the data uses you intend to allow.',
        'No password reset is required because password credentials were not exposed.',
      ],
    },
    regulatoryReportDraft: {
      ...regulatoryBody,
      integrityHash,
    },
  };
}

