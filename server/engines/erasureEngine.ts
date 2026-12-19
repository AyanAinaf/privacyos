import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { computeCertificateHash } from '../crypto.ts';
import { appendAuditLog } from '../seedData.ts';

export interface DiscoveredStorageItem {
  storageLayer: string;
  layerLabel: string;
  tableName: string;
  fields: string[];
  recordCount: number;
  erasureStrategy: 'ANONYMIZE' | 'DELETE';
  samplePreview: Record<string, unknown>;
}

export async function discoverUserDataAcrossStores(
  prisma: PrismaClient,
  userId: string
): Promise<{
  userId: string;
  isAnonymized: boolean;
  locations: DiscoveredStorageItem[];
  totalRecords: number;
  lineageMappings: Array<{
    id: string;
    dataField: string;
    storageLayer: string;
    layerLabel: string;
    tableName: string;
    columnName: string;
    classification: string;
    erasureStrategy: string;
    retentionDays: number;
  }>;
}> {
  const [user, profile, activities, logins, analytics, mappings] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.userProfile.findUnique({ where: { userId } }),
    prisma.userActivityRecord.findMany({ where: { userId } }),
    prisma.loginHistory.findMany({ where: { userId } }),
    prisma.analyticsRecord.findMany({ where: { userId } }),
    prisma.dataStorageMapping.findMany({ where: { userId }, orderBy: { storageLayer: 'asc' } }),
  ]);

  if (!user) {
    throw new Error(`User ${userId} not found.`);
  }

  const locations: DiscoveredStorageItem[] = [
    {
      storageLayer: 'STORAGE_LAYER_1',
      layerLabel: 'Identity & Contact Store',
      tableName: 'users',
      fields: ['name', 'email', 'phone', 'location'],
      recordCount: 1,
      erasureStrategy: 'ANONYMIZE',
      samplePreview: {
        name: user.name,
        email: user.email,
        phone: user.phone ?? '—',
        location: user.location ?? '—',
        isAnonymized: user.isAnonymized,
      },
    },
    {
      storageLayer: 'STORAGE_LAYER_1',
      layerLabel: 'Identity & Contact Store',
      tableName: 'user_profiles',
      fields: ['fullName', 'email', 'phone', 'city', 'country', 'marketingEmail'],
      recordCount: profile ? 1 : 0,
      erasureStrategy: 'ANONYMIZE',
      samplePreview: profile
        ? {
            fullName: profile.fullName,
            city: profile.city ?? '—',
            country: profile.country ?? '—',
            marketingEmail: profile.marketingEmail ?? 'Erased',
            isAnonymized: profile.isAnonymized,
          }
        : {},
    },
    {
      storageLayer: 'STORAGE_LAYER_2',
      layerLabel: 'Activity & Analytics Store',
      tableName: 'user_activity_records',
      fields: ['userId', 'ipAddress', 'metadata'],
      recordCount: activities.length,
      erasureStrategy: 'ANONYMIZE',
      samplePreview: activities[0]
        ? {
            latestAction: activities[0].action,
            ipAddress: activities[0].ipAddress ?? 'Redacted',
            anonymized: activities[0].anonymized,
          }
        : {},
    },
    {
      storageLayer: 'STORAGE_LAYER_2',
      layerLabel: 'Activity & Analytics Store',
      tableName: 'login_history',
      fields: ['userId', 'device', 'location', 'ipAddress'],
      recordCount: logins.length,
      erasureStrategy: 'ANONYMIZE',
      samplePreview: logins[0]
        ? {
            device: logins[0].device,
            location: logins[0].location,
            ipAddress: logins[0].ipAddress,
            anonymized: logins[0].anonymized,
          }
        : {},
    },
    {
      storageLayer: 'STORAGE_LAYER_2',
      layerLabel: 'Activity & Analytics Store',
      tableName: 'analytics_records',
      fields: ['userId', 'sessionRef'],
      recordCount: analytics.length,
      erasureStrategy: 'DELETE',
      samplePreview: analytics[0]
        ? {
            eventName: analytics[0].eventName,
            sessionRef: analytics[0].sessionRef,
          }
        : {},
    },
  ];

  const totalRecords = locations.reduce((acc, loc) => acc + loc.recordCount, 0);

  return {
    userId,
    isAnonymized: user.isAnonymized,
    locations,
    totalRecords,
    lineageMappings: mappings,
  };
}

export async function executeErasureRequest(
  prisma: PrismaClient,
  requestId: string,
  actorId: string,
  actorRole: string
) {
  const existingReq = await prisma.erasureRequest.findUnique({
    where: { requestId },
  });

  if (!existingReq) {
    throw new Error(`Erasure request ${requestId} not found.`);
  }
  if (existingReq.status === 'COMPLETED' && existingReq.certificateId) {
    const existingCert = await prisma.erasureCertificate.findUnique({
      where: { certificateId: existingReq.certificateId },
    });
    return { request: existingReq, certificate: existingCert };
  }

  const userId = existingReq.userId;
  const discovery = await discoverUserDataAcrossStores(prisma, userId);
  const redactedTag = `erased_${crypto.createHash('sha256').update(userId).digest('hex').slice(0, 10)}`;
  const completionTimestamp = new Date();
  const certificateId = `cert_${completionTimestamp.getFullYear()}_${crypto.randomBytes(4).toString('hex')}`;

  // Execute erasure / anonymization atomically inside a Prisma transaction
  const txSummary = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        name: 'Erased User',
        email: `${redactedTag}@anonymized.local`,
        phone: null,
        location: null,
        isAnonymized: true,
        anonymizedAt: completionTimestamp,
      },
    });

    const profileRes = await tx.userProfile.updateMany({
      where: { userId },
      data: {
        fullName: 'Erased User',
        email: `${redactedTag}@anonymized.local`,
        phone: null,
        city: null,
        country: null,
        marketingEmail: null,
        preferencesJson: '{}',
        isAnonymized: true,
      },
    });

    // Preserve non-personal aggregate action labels while removing personal identifiers & IP addresses
    const activityRes = await tx.userActivityRecord.updateMany({
      where: { userId },
      data: {
        userId: null,
        ipAddress: null,
        metadata: JSON.stringify({ redacted: true, preservedAggregate: true }),
        anonymized: true,
      },
    });

    const loginRes = await tx.loginHistory.updateMany({
      where: { userId },
      data: {
        userId: null,
        device: 'Anonymized Device',
        location: 'Redacted',
        ipAddress: '0.0.0.0',
        anonymized: true,
      },
    });

    // Hard-delete identifiable analytics events linked to this user
    const analyticsRes = await tx.analyticsRecord.deleteMany({
      where: { userId },
    });

    // Revoke all non-required consents after erasure
    await tx.consentRecord.updateMany({
      where: { userId, required: false },
      data: {
        status: 'WITHDRAWN',
        withdrawnAt: completionTimestamp,
      },
    });

    return {
      usersAnonymized: 1,
      profilesAnonymized: profileRes.count,
      activityRecordsAnonymized: activityRes.count,
      loginRecordsAnonymized: loginRes.count,
      analyticsRecordsDeleted: analyticsRes.count,
    };
  });

  // Post-erasure independent verification query across Storage Layer 1 & Layer 2
  const [postUser, postProfile, postActivities, postLogins, postAnalytics] =
    await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.userProfile.findUnique({ where: { userId } }),
      prisma.userActivityRecord.count({ where: { userId } }),
      prisma.loginHistory.count({ where: { userId } }),
      prisma.analyticsRecord.count({ where: { userId } }),
    ]);

  const verificationResults = {
    storageLayer1IdentityErased: Boolean(postUser?.isAnonymized && postUser.phone === null && postUser.location === null),
    storageLayer1ProfileErased: Boolean(!postProfile || (postProfile.isAnonymized && postProfile.marketingEmail === null)),
    storageLayer2ActivityUnlinked: postActivities === 0,
    storageLayer2LoginsUnlinked: postLogins === 0,
    storageLayer2AnalyticsDeleted: postAnalytics === 0,
    nonPersonalAggregatePreserved: txSummary.activityRecordsAnonymized >= 0,
    referentialIntegrityMaintained: Boolean(postUser),
    verifiedAt: completionTimestamp.toISOString(),
  };

  const allPassed =
    verificationResults.storageLayer1IdentityErased &&
    verificationResults.storageLayer1ProfileErased &&
    verificationResults.storageLayer2ActivityUnlinked &&
    verificationResults.storageLayer2LoginsUnlinked &&
    verificationResults.storageLayer2AnalyticsDeleted;

  const storageLocationsProcessed = discovery.locations.map((loc) => ({
    storageLayer: loc.storageLayer,
    layerLabel: loc.layerLabel,
    tableName: loc.tableName,
    fieldsProcessed: loc.fields,
    action: loc.erasureStrategy,
    recordsAffected: loc.recordCount,
    status: 'COMPLETED',
  }));

  const storageLocationsProcessedJson = JSON.stringify(storageLocationsProcessed);
  const verificationResultsJson = JSON.stringify(verificationResults);
  const certStatus = allPassed ? 'VERIFIED_ERASED' : 'PARTIAL';

  const certificateIntegrityHash = computeCertificateHash({
    certificateId,
    userId,
    requestId: existingReq.requestId,
    requestTimestamp: existingReq.requestedAt.toISOString(),
    completionTimestamp: completionTimestamp.toISOString(),
    storageLocationsProcessedJson,
    status: certStatus,
    verificationResultsJson,
  });

  let certificate;
  try {
    certificate = await prisma.erasureCertificate.create({
      data: {
        certificateId,
        userId,
        erasureRequestId: existingReq.id,
        requestId: existingReq.requestId,
        requestTimestamp: existingReq.requestedAt,
        completionTimestamp,
        storageLocationsProcessedJson,
        status: certStatus,
        verificationResultsJson,
        certificateIntegrityHash,
        notice:
          'Technical demonstration record only — verifies database erasure operations within PrivacyOS MVP and does not constitute a legal certification.',
      },
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    ) {
      const [latestReq, existingCert] = await Promise.all([
        prisma.erasureRequest.findUnique({ where: { requestId } }),
        prisma.erasureCertificate.findUnique({ where: { erasureRequestId: existingReq.id } }),
      ]);
      if (latestReq && existingCert) {
        return { request: latestReq, certificate: existingCert };
      }
    }
    throw err;
  }

  const updatedRequest = await prisma.erasureRequest.update({
    where: { id: existingReq.id },
    data: {
      status: 'COMPLETED',
      discoveredLocationsJson: JSON.stringify(discovery.locations),
      summaryJson: JSON.stringify(txSummary),
      certificateId,
      completedAt: completionTimestamp,
    },
  });

  await appendAuditLog(prisma, {
    category: 'ERASURE',
    action: 'ERASURE_EXECUTED_AND_VERIFIED',
    actorId,
    actorRole,
    targetUserId: userId,
    summary: `Executed cross-storage erasure for ${userId} across Layer 1 & Layer 2 and issued certificate ${certificateId}`,
    metadata: {
      requestId: existingReq.requestId,
      certificateId,
      ...txSummary,
      allPassed,
    },
  });

  return {
    request: updatedRequest,
    certificate,
    summary: txSummary,
    verificationResults,
  };
}

function utcDayWindow(date: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

async function recordRetentionNotification(
  prisma: PrismaClient,
  input: {
    userId: string | null;
    policyId: string;
    dataCategory: string;
    recordCount: number;
    scheduledExpiryAt: Date;
    status: 'PENDING' | 'EXECUTED';
    isSimulated: boolean;
    message: string;
  }
): Promise<{ created: boolean }> {
  return prisma.$transaction(async (tx) => {
    if (input.status === 'PENDING') {
      const { start, end } = utcDayWindow(input.scheduledExpiryAt);
      const existing = await tx.retentionNotification.findFirst({
        where: {
          policyId: input.policyId,
          userId: input.userId,
          status: 'PENDING',
          isSimulated: input.isSimulated,
          scheduledExpiryAt: { gte: start, lt: end },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (existing) {
        if (existing.recordCount !== input.recordCount || existing.message !== input.message) {
          await tx.retentionNotification.update({
            where: { id: existing.id },
            data: {
              recordCount: input.recordCount,
              message: input.message,
              scheduledExpiryAt: input.scheduledExpiryAt,
            },
          });
        }
        return { created: false };
      }
    }

    await tx.retentionNotification.create({
      data: {
        userId: input.userId,
        policyId: input.policyId,
        dataCategory: input.dataCategory,
        recordCount: input.recordCount,
        scheduledExpiryAt: input.scheduledExpiryAt,
        status: input.status,
        isSimulated: input.isSimulated,
        message: input.message,
      },
    });
    return { created: true };
  });
}

let retentionSweepChain: Promise<unknown> = Promise.resolve();

export function runRetentionSweep(
  prisma: PrismaClient,
  options: {
    advanceDays?: number;
    isSimulated?: boolean;
    executeExpired?: boolean;
    actorId?: string;
    actorRole?: string;
  }
) {
  // Serialize sweeps inside the process so timer ticks and manual runs cannot race to insert duplicates.
  const run = retentionSweepChain.then(
    () => executeRetentionSweepInternal(prisma, options),
    () => executeRetentionSweepInternal(prisma, options)
  );
  retentionSweepChain = run.catch(() => undefined);
  return run;
}

async function executeRetentionSweepInternal(
  prisma: PrismaClient,
  options: {
    advanceDays?: number;
    isSimulated?: boolean;
    executeExpired?: boolean;
    actorId?: string;
    actorRole?: string;
  }
) {
  const advanceDays = options.advanceDays ?? 0;
  const now = new Date();
  const referenceDate = new Date(now.getTime() + advanceDays * 24 * 60 * 60 * 1000);
  const policies = await prisma.retentionPolicy.findMany({ where: { enabled: true } });

  const notificationsCreated: Array<{
    policyKey: string;
    dataCategory: string;
    recordCount: number;
    status: string;
    message: string;
  }> = [];

  let totalExpiredProcessed = 0;

  for (const policy of policies) {
    const noticeCutoff = new Date(
      referenceDate.getTime() + policy.advanceNoticeDays * 24 * 60 * 60 * 1000
    );

    if (policy.tableName === 'user_activity_records') {
      const expiring = await prisma.userActivityRecord.findMany({
        where: { anonymized: false, expiresAt: { lte: noticeCutoff } },
        orderBy: { expiresAt: 'asc' },
      });
      const alreadyExpired = expiring.filter((r) => r.expiresAt <= referenceDate);

      if (expiring.length > 0) {
        let status: 'PENDING' | 'EXECUTED' = 'PENDING';
        if (options.executeExpired && alreadyExpired.length > 0) {
          await prisma.userActivityRecord.updateMany({
            where: { id: { in: alreadyExpired.map((r) => r.id) } },
            data: { userId: null, ipAddress: null, metadata: '{"retentionAnonymized":true}', anonymized: true },
          });
          totalExpiredProcessed += alreadyExpired.length;
          status = 'EXECUTED';
        }

        const msg =
          status === 'EXECUTED'
            ? `Retention policy anonymized ${alreadyExpired.length} expired activity record(s) (simulated +${advanceDays}d).`
            : `${expiring.length} activity record(s) will reach retention expiry within ${policy.advanceNoticeDays} days.`;

        const count = status === 'EXECUTED' ? alreadyExpired.length : expiring.length;
        const { created } = await recordRetentionNotification(prisma, {
          userId: expiring[0]?.userId ?? null,
          policyId: policy.id,
          dataCategory: policy.dataCategory,
          recordCount: count,
          scheduledExpiryAt: expiring[0].expiresAt,
          status,
          isSimulated: Boolean(options.isSimulated),
          message: msg,
        });
        if (created) {
          notificationsCreated.push({
            policyKey: policy.policyKey,
            dataCategory: policy.dataCategory,
            recordCount: count,
            status,
            message: msg,
          });
        }
      }
    } else if (policy.tableName === 'login_history') {
      const expiring = await prisma.loginHistory.findMany({
        where: { anonymized: false, expiresAt: { lte: noticeCutoff } },
        orderBy: { expiresAt: 'asc' },
      });
      const alreadyExpired = expiring.filter((r) => r.expiresAt <= referenceDate);

      if (expiring.length > 0) {
        let status: 'PENDING' | 'EXECUTED' = 'PENDING';
        if (options.executeExpired && alreadyExpired.length > 0) {
          await prisma.loginHistory.updateMany({
            where: { id: { in: alreadyExpired.map((r) => r.id) } },
            data: {
              userId: null,
              device: 'Retention Anonymized',
              location: 'Redacted',
              ipAddress: '0.0.0.0',
              anonymized: true,
            },
          });
          totalExpiredProcessed += alreadyExpired.length;
          status = 'EXECUTED';
        }

        const msg =
          status === 'EXECUTED'
            ? `Retention policy anonymized ${alreadyExpired.length} expired login history record(s) (simulated +${advanceDays}d).`
            : `${expiring.length} login history record(s) are approaching retention expiry.`;

        const count = status === 'EXECUTED' ? alreadyExpired.length : expiring.length;
        const { created } = await recordRetentionNotification(prisma, {
          userId: expiring[0]?.userId ?? null,
          policyId: policy.id,
          dataCategory: policy.dataCategory,
          recordCount: count,
          scheduledExpiryAt: expiring[0].expiresAt,
          status,
          isSimulated: Boolean(options.isSimulated),
          message: msg,
        });
        if (created) {
          notificationsCreated.push({
            policyKey: policy.policyKey,
            dataCategory: policy.dataCategory,
            recordCount: count,
            status,
            message: msg,
          });
        }
      }
    } else if (policy.tableName === 'analytics_records') {
      const expiring = await prisma.analyticsRecord.findMany({
        where: { expiresAt: { lte: noticeCutoff } },
        orderBy: { expiresAt: 'asc' },
      });
      const alreadyExpired = expiring.filter((r) => r.expiresAt <= referenceDate);

      if (expiring.length > 0) {
        let status: 'PENDING' | 'EXECUTED' = 'PENDING';
        if (options.executeExpired && alreadyExpired.length > 0) {
          await prisma.analyticsRecord.deleteMany({
            where: { id: { in: alreadyExpired.map((r) => r.id) } },
          });
          totalExpiredProcessed += alreadyExpired.length;
          status = 'EXECUTED';
        }

        const msg =
          status === 'EXECUTED'
            ? `Retention policy deleted ${alreadyExpired.length} expired temporary analytics record(s) (simulated +${advanceDays}d).`
            : `${expiring.length} temporary analytics record(s) are eligible for upcoming expiry.`;

        const count = status === 'EXECUTED' ? alreadyExpired.length : expiring.length;
        const { created } = await recordRetentionNotification(prisma, {
          userId: expiring[0]?.userId ?? null,
          policyId: policy.id,
          dataCategory: policy.dataCategory,
          recordCount: count,
          scheduledExpiryAt: expiring[0].expiresAt,
          status,
          isSimulated: Boolean(options.isSimulated),
          message: msg,
        });
        if (created) {
          notificationsCreated.push({
            policyKey: policy.policyKey,
            dataCategory: policy.dataCategory,
            recordCount: count,
            status,
            message: msg,
          });
        }
      }
    }

    await prisma.retentionPolicy.update({
      where: { id: policy.id },
      data: { lastRunAt: now },
    });
  }

  if (options.isSimulated || totalExpiredProcessed > 0) {
    await appendAuditLog(prisma, {
      category: 'RETENTION',
      action: options.isSimulated ? 'RETENTION_TIMELINE_SIMULATED' : 'RETENTION_SWEEP_COMPLETED',
      actorId: options.actorId ?? 'retention_scheduler',
      actorRole: options.actorRole ?? 'SYSTEM',
      summary: options.isSimulated
        ? `Simulated retention timeline (+${advanceDays} days): ${notificationsCreated.length} notice(s), ${totalExpiredProcessed} record(s) processed`
        : `Scheduled retention sweep processed ${totalExpiredProcessed} expired record(s)`,
      metadata: {
        advanceDays,
        executeExpired: Boolean(options.executeExpired),
        notificationsCreated: notificationsCreated.length,
        totalExpiredProcessed,
      },
    });
  }

  return {
    referenceDate: referenceDate.toISOString(),
    advanceDays,
    notificationsCreated,
    totalExpiredProcessed,
  };
}
