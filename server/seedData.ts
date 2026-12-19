import crypto from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  GENESIS_HASH,
  computeAuditLogHash,
  computeConsentEventHash,
} from './crypto.ts';

export const PRIMARY_SEED_USER_ID = 'user_402';

export const DEFAULT_CONSENT_TEMPLATES = [
  {
    dataField: 'Name',
    purpose: 'Account Registration',
    purposeKey: 'name_registration',
    status: 'GRANTED',
    legalBasis: 'Contractual Necessity',
    description: 'Used to create and display your account identity inside the application.',
    required: true,
  },
  {
    dataField: 'Email',
    purpose: 'Account Communication',
    purposeKey: 'email_account',
    status: 'GRANTED',
    legalBasis: 'Contractual Necessity',
    description: 'Essential security notices, password resets, and erasure confirmation receipts.',
    required: true,
  },
  {
    dataField: 'Email',
    purpose: 'Marketing',
    purposeKey: 'email_marketing',
    status: 'DENIED',
    legalBasis: 'Explicit Consent',
    description: 'Promotional newsletters, product announcements, and seasonal campaign emails.',
    required: false,
  },
  {
    dataField: 'Phone',
    purpose: 'Promotional Messages',
    purposeKey: 'phone_promotions',
    status: 'DENIED',
    legalBasis: 'Explicit Consent',
    description: 'SMS offers, discounts, and promotional alerts sent to your phone number.',
    required: false,
  },
  {
    dataField: 'Location',
    purpose: 'Location-based Services',
    purposeKey: 'location_services',
    status: 'DENIED',
    legalBasis: 'Explicit Consent',
    description: 'Approximate city lookup for regional recommendations and local service matching.',
    required: false,
  },
  {
    dataField: 'Activity Data',
    purpose: 'Analytics',
    purposeKey: 'activity_analytics',
    status: 'GRANTED',
    legalBasis: 'Explicit Consent',
    description: 'Product usage telemetry and session duration records used to improve reliability.',
    required: false,
  },
] as const;

export const SYNTHETIC_USERS = [
  {
    id: 'user_402',
    email: 'ananya.mehta@example.test',
    name: 'Ananya Mehta',
    phone: '+91-98200-40218',
    location: 'Bengaluru, India',
    city: 'Bengaluru',
    country: 'India',
  },
  {
    id: 'user_403',
    email: 'rohan.kulkarni@example.test',
    name: 'Rohan Kulkarni',
    phone: '+91-98200-40391',
    location: 'Pune, India',
    city: 'Pune',
    country: 'India',
  },
  {
    id: 'user_404',
    email: 'maya.patel@example.test',
    name: 'Maya Patel',
    phone: '+91-98200-40452',
    location: 'Mumbai, India',
    city: 'Mumbai',
    country: 'India',
  },
  {
    id: 'user_405',
    email: 'arjun.nair@example.test',
    name: 'Arjun Nair',
    phone: '+91-98200-40514',
    location: 'Kochi, India',
    city: 'Kochi',
    country: 'India',
  },
] as const;

export const DEFAULT_RETENTION_POLICIES = [
  {
    policyKey: 'activity_data_30d',
    dataCategory: 'User Activity Data',
    storageLayer: 'STORAGE_LAYER_2',
    tableName: 'user_activity_records',
    retentionDays: 30,
    advanceNoticeDays: 7,
    action: 'ANONYMIZE',
  },
  {
    policyKey: 'login_history_30d',
    dataCategory: 'Login History',
    storageLayer: 'STORAGE_LAYER_2',
    tableName: 'login_history',
    retentionDays: 30,
    advanceNoticeDays: 7,
    action: 'ANONYMIZE',
  },
  {
    policyKey: 'temp_analytics_7d',
    dataCategory: 'Temporary Analytics Records',
    storageLayer: 'STORAGE_LAYER_2',
    tableName: 'analytics_records',
    retentionDays: 7,
    advanceNoticeDays: 2,
    action: 'DELETE',
  },
] as const;

function buildLineageMappings(userId: string) {
  return [
    {
      userId,
      dataField: 'Name',
      storageLayer: 'STORAGE_LAYER_1',
      layerLabel: 'Identity & Contact Store',
      tableName: 'users',
      columnName: 'name',
      classification: 'PII',
      erasureStrategy: 'ANONYMIZE',
      retentionDays: 365,
    },
    {
      userId,
      dataField: 'Email',
      storageLayer: 'STORAGE_LAYER_1',
      layerLabel: 'Identity & Contact Store',
      tableName: 'users',
      columnName: 'email',
      classification: 'CONTACT',
      erasureStrategy: 'ANONYMIZE',
      retentionDays: 365,
    },
    {
      userId,
      dataField: 'Phone',
      storageLayer: 'STORAGE_LAYER_1',
      layerLabel: 'Identity & Contact Store',
      tableName: 'users',
      columnName: 'phone',
      classification: 'CONTACT',
      erasureStrategy: 'ANONYMIZE',
      retentionDays: 365,
    },
    {
      userId,
      dataField: 'Location',
      storageLayer: 'STORAGE_LAYER_1',
      layerLabel: 'Identity & Contact Store',
      tableName: 'user_profiles',
      columnName: 'city, country',
      classification: 'LOCATION',
      erasureStrategy: 'ANONYMIZE',
      retentionDays: 180,
    },
    {
      userId,
      dataField: 'Marketing Email',
      storageLayer: 'STORAGE_LAYER_1',
      layerLabel: 'Identity & Contact Store',
      tableName: 'user_profiles',
      columnName: 'marketingEmail',
      classification: 'CONTACT',
      erasureStrategy: 'DELETE',
      retentionDays: 90,
    },
    {
      userId,
      dataField: 'Activity Log',
      storageLayer: 'STORAGE_LAYER_2',
      layerLabel: 'Activity & Analytics Store',
      tableName: 'user_activity_records',
      columnName: 'userId, ipAddress, metadata',
      classification: 'BEHAVIORAL',
      erasureStrategy: 'ANONYMIZE',
      retentionDays: 30,
    },
    {
      userId,
      dataField: 'Login History',
      storageLayer: 'STORAGE_LAYER_2',
      layerLabel: 'Activity & Analytics Store',
      tableName: 'login_history',
      columnName: 'userId, device, location, ipAddress',
      classification: 'LOCATION',
      erasureStrategy: 'ANONYMIZE',
      retentionDays: 30,
    },
    {
      userId,
      dataField: 'Analytics Events',
      storageLayer: 'STORAGE_LAYER_2',
      layerLabel: 'Activity & Analytics Store',
      tableName: 'analytics_records',
      columnName: 'userId, sessionRef',
      classification: 'BEHAVIORAL',
      erasureStrategy: 'DELETE',
      retentionDays: 7,
    },
  ];
}

let consentHistoryMutex: Promise<unknown> = Promise.resolve();
let auditLogMutex: Promise<unknown> = Promise.resolve();

function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === 'P2002';
}

export function appendConsentHistory(
  prisma: PrismaClient,
  params: {
    userId: string;
    dataField: string;
    purpose: string;
    purposeKey: string;
    previousState: string;
    newState: string;
    actorId: string;
    reason: string;
    timestamp?: Date;
  }
) {
  const exec = async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const last = await prisma.consentHistoryEvent.findFirst({
          orderBy: { sequence: 'desc' },
        });
        const sequence = last ? last.sequence + 1 : 1;
        const previousHash = last ? last.currentHash : GENESIS_HASH;
        const timestamp = params.timestamp ?? new Date();
        const eventId = `cev_${String(sequence).padStart(4, '0')}_${crypto.randomBytes(3).toString('hex')}`;
        const currentHash = computeConsentEventHash({
          sequence,
          eventId,
          userId: params.userId,
          dataField: params.dataField,
          purposeKey: params.purposeKey,
          previousState: params.previousState,
          newState: params.newState,
          actorId: params.actorId,
          timestamp: timestamp.toISOString(),
          previousHash,
        });

        return await prisma.consentHistoryEvent.create({
          data: {
            sequence,
            eventId,
            userId: params.userId,
            dataField: params.dataField,
            purpose: params.purpose,
            purposeKey: params.purposeKey,
            previousState: params.previousState,
            newState: params.newState,
            actorId: params.actorId,
            reason: params.reason,
            timestamp,
            previousHash,
            currentHash,
          },
        });
      } catch (err) {
        if (!isUniqueConstraintError(err) || attempt === 3) throw err;
      }
    }
    throw new Error('Failed to append consent history event.');
  };

  const task = consentHistoryMutex.then(exec, exec);
  consentHistoryMutex = task.catch(() => undefined);
  return task;
}

export function appendAuditLog(
  prisma: PrismaClient,
  params: {
    category: 'CONSENT' | 'ERASURE' | 'RETENTION' | 'SECURITY' | 'AUTH' | 'SYSTEM';
    action: string;
    actorId: string;
    actorRole: string;
    targetUserId?: string | null;
    summary: string;
    metadata?: Record<string, unknown>;
    timestamp?: Date;
  }
) {
  const exec = async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const last = await prisma.auditLog.findFirst({
          orderBy: { sequence: 'desc' },
        });
        const sequence = last ? last.sequence + 1 : 1;
        const previousHash = last ? last.currentHash : GENESIS_HASH;
        const timestamp = params.timestamp ?? new Date();
        const eventId = `aud_${String(sequence).padStart(4, '0')}_${crypto.randomBytes(3).toString('hex')}`;
        const metadataJson = JSON.stringify(params.metadata ?? {});
        const targetUserId = params.targetUserId ?? null;
        const currentHash = computeAuditLogHash({
          sequence,
          eventId,
          category: params.category,
          action: params.action,
          actorId: params.actorId,
          actorRole: params.actorRole,
          targetUserId,
          summary: params.summary,
          metadataJson,
          timestamp: timestamp.toISOString(),
          previousHash,
        });

        return await prisma.auditLog.create({
          data: {
            sequence,
            eventId,
            category: params.category,
            action: params.action,
            actorId: params.actorId,
            actorRole: params.actorRole,
            targetUserId,
            summary: params.summary,
            metadataJson,
            timestamp,
            previousHash,
            currentHash,
          },
        });
      } catch (err) {
        if (!isUniqueConstraintError(err) || attempt === 3) throw err;
      }
    }
    throw new Error('Failed to append audit log entry.');
  };

  const task = auditLogMutex.then(exec, exec);
  auditLogMutex = task.catch(() => undefined);
  return task;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

export async function seedSyntheticUserLayer2(
  prisma: PrismaClient | Prisma.TransactionClient,
  userId: string,
  city: string,
  now = new Date()
) {
  const ipSuffix = userId.slice(-2);
  await prisma.userActivityRecord.createMany({
    data: [
      {
        userId,
        action: 'VIEW_PRIVACY_SETTINGS',
        resource: '/portal/consent',
        metadata: JSON.stringify({ browser: 'Chrome 131', referrer: 'account_menu' }),
        ipAddress: `10.42.18.${ipSuffix}`,
        createdAt: addDays(now, -2),
        expiresAt: addDays(now, 28),
      },
      {
        userId,
        action: 'UPDATE_PROFILE',
        resource: '/account/profile',
        metadata: JSON.stringify({ fieldsUpdated: ['city'] }),
        ipAddress: `10.42.18.${ipSuffix}`,
        createdAt: addDays(now, -12),
        expiresAt: addDays(now, 18),
      },
      {
        userId,
        action: 'DOWNLOAD_RECEIPT',
        resource: '/orders/inv_9102',
        metadata: JSON.stringify({ format: 'pdf' }),
        ipAddress: `10.42.19.${ipSuffix}`,
        createdAt: addDays(now, -26),
        expiresAt: addDays(now, 4), // Near expiry for retention simulation!
      },
    ],
  });

  await prisma.loginHistory.createMany({
    data: [
      {
        userId,
        device: 'MacBook Pro · Safari 18',
        location: `${city}, India`,
        ipAddress: `10.42.18.${ipSuffix}`,
        loggedInAt: addDays(now, -1),
        expiresAt: addDays(now, 29),
      },
      {
        userId,
        device: 'Pixel 9 · Mobile Web',
        location: `${city}, India`,
        ipAddress: `10.42.24.${ipSuffix}`,
        loggedInAt: addDays(now, -25),
        expiresAt: addDays(now, 5), // Near expiry
      },
    ],
  });

  await prisma.analyticsRecord.createMany({
    data: [
      {
        userId,
        eventName: 'dashboard_section_viewed',
        category: 'engagement',
        sessionRef: `sess_${userId}_a1`,
        durationMs: 14200,
        recordedAt: addDays(now, -1),
        expiresAt: addDays(now, 6),
      },
      {
        userId,
        eventName: 'consent_matrix_opened',
        category: 'governance',
        sessionRef: `sess_${userId}_b2`,
        durationMs: 8450,
        recordedAt: addDays(now, -6),
        expiresAt: addDays(now, 1), // Eligible soon!
      },
    ],
  });
}

export async function seedDatabase(prisma: PrismaClient) {
  const now = new Date();

  // Ensure administrator identity exists (password is claimed via first-run form or ADMIN_PASSCODE env)
  await prisma.user.upsert({
    where: { id: 'admin_01' },
    update: {},
    create: {
      id: 'admin_01',
      email: 'admin@privacyos.local',
      name: 'Privacy Officer',
      role: 'ADMIN',
      phone: null,
      location: 'Governance Console',
    },
  });

  // Retention policies
  for (const policy of DEFAULT_RETENTION_POLICIES) {
    await prisma.retentionPolicy.upsert({
      where: { policyKey: policy.policyKey },
      update: {},
      create: {
        ...policy,
        enabled: true,
      },
    });
  }

  // Check if primary synthetic user already exists
  const existingPrimary = await prisma.user.findUnique({ where: { id: PRIMARY_SEED_USER_ID } });
  if (existingPrimary) {
    return;
  }

  // Seed synthetic users
  for (const u of SYNTHETIC_USERS) {
    await prisma.user.create({
      data: {
        id: u.id,
        email: u.email,
        name: u.name,
        role: 'USER',
        phone: u.phone,
        location: u.location,
        profile: {
          create: {
            fullName: u.name,
            email: u.email,
            phone: u.phone,
            city: u.city,
            country: u.country,
            marketingEmail: u.email,
            preferencesJson: JSON.stringify({
              digestFrequency: 'weekly',
              language: 'en-IN',
            }),
          },
        },
      },
    });

    // Data lineage mappings
    await prisma.dataStorageMapping.createMany({
      data: buildLineageMappings(u.id),
    });

    // Layer 2 records
    await seedSyntheticUserLayer2(prisma, u.id, u.city, now);

    // Consent records
    for (let i = 0; i < DEFAULT_CONSENT_TEMPLATES.length; i++) {
      const tpl = DEFAULT_CONSENT_TEMPLATES[i];
      const isGranted = tpl.status === 'GRANTED';
      await prisma.consentRecord.create({
        data: {
          userId: u.id,
          dataField: tpl.dataField,
          purpose: tpl.purpose,
          purposeKey: tpl.purposeKey,
          status: tpl.status,
          legalBasis: tpl.legalBasis,
          description: tpl.description,
          required: tpl.required,
          grantedAt: isGranted ? addDays(now, -20 + i) : null,
          withdrawnAt: isGranted ? null : addDays(now, -15 + i),
        },
      });
    }
  }

  // Seed initial hash-chained consent history for primary user_402
  for (let i = 0; i < DEFAULT_CONSENT_TEMPLATES.length; i++) {
    const tpl = DEFAULT_CONSENT_TEMPLATES[i];
    await appendConsentHistory(prisma, {
      userId: PRIMARY_SEED_USER_ID,
      dataField: tpl.dataField,
      purpose: tpl.purpose,
      purposeKey: tpl.purposeKey,
      previousState: 'UNSET',
      newState: tpl.status,
      actorId: PRIMARY_SEED_USER_ID,
      reason: 'Initial onboarding consent selection',
      timestamp: addDays(now, -20 + i),
    });
  }

  // Seed baseline marketing dispatch logs for realism
  await prisma.marketingDispatchLog.create({
    data: {
      userId: PRIMARY_SEED_USER_ID,
      channel: 'EMAIL',
      campaign: 'Q4 Product Highlights',
      subject: 'See what changed in your account this quarter',
      status: 'BLOCKED_BY_CONSENT',
      reason: 'Consent denied for Email / Marketing',
      createdAt: addDays(now, -3),
    },
  });

  // Seed initial system audit entries
  await appendAuditLog(prisma, {
    category: 'SYSTEM',
    action: 'REGISTRY_INITIALIZED',
    actorId: 'system',
    actorRole: 'SYSTEM',
    summary: 'Initialized PrivacyOS data lineage registry across Storage Layer 1 and Storage Layer 2',
    metadata: { syntheticUsers: SYNTHETIC_USERS.length, storageLayers: 2 },
    timestamp: addDays(now, -21),
  });

  await appendAuditLog(prisma, {
    category: 'CONSENT',
    action: 'CONSENT_BASELINE_RECORDED',
    actorId: PRIMARY_SEED_USER_ID,
    actorRole: 'USER',
    targetUserId: PRIMARY_SEED_USER_ID,
    summary: 'Recorded baseline purpose-based consent preferences for user_402',
    metadata: { granted: 3, denied: 3 },
    timestamp: addDays(now, -20),
  });

  await appendAuditLog(prisma, {
    category: 'CONSENT',
    action: 'MARKETING_EMAIL_BLOCKED',
    actorId: 'consent_middleware',
    actorRole: 'SYSTEM',
    targetUserId: PRIMARY_SEED_USER_ID,
    summary: 'Blocked promotional email dispatch to user_402 (Email / Marketing denied)',
    metadata: { campaign: 'Q4 Product Highlights', purposeKey: 'email_marketing' },
    timestamp: addDays(now, -3),
  });

  // Seed one baseline benign security access event (ALLOWED)
  await prisma.securityEvent.create({
    data: {
      eventId: 'sec_0001_init',
      eventType: 'DATABASE_ACCESS',
      actorId: 'support_console',
      endpoint: '/api/portal/summary',
      targetTable: 'users',
      requestedFieldsJson: JSON.stringify(['id', 'name']),
      recordCount: 1,
      affectedUserIdsJson: JSON.stringify([PRIMARY_SEED_USER_ID]),
      outcome: 'ALLOWED',
      severity: 'LOW',
      detectionRule: 'NORMAL_SCOPED_ACCESS',
      details: 'Routine single-user identity check authorized for scoped session.',
      createdAt: addDays(now, -2),
    },
  });
}

export async function resetSyntheticUser402(prisma: PrismaClient) {
  const user = SYNTHETIC_USERS[0];
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.erasureCertificate.deleteMany({ where: { userId: user.id } });
    await tx.erasureRequest.deleteMany({ where: { userId: user.id } });
    await tx.retentionNotification.deleteMany({ where: { userId: user.id } });
    await tx.userActivityRecord.deleteMany({ where: { userId: user.id } });
    await tx.loginHistory.deleteMany({ where: { userId: user.id } });
    await tx.analyticsRecord.deleteMany({ where: { userId: user.id } });
    await tx.dataStorageMapping.deleteMany({ where: { userId: user.id } });

    await tx.user.update({
      where: { id: user.id },
      data: {
        email: user.email,
        name: user.name,
        phone: user.phone,
        location: user.location,
        isAnonymized: false,
        anonymizedAt: null,
      },
    });

    await tx.userProfile.upsert({
      where: { userId: user.id },
      update: {
        fullName: user.name,
        email: user.email,
        phone: user.phone,
        city: user.city,
        country: user.country,
        marketingEmail: user.email,
        isAnonymized: false,
      },
      create: {
        userId: user.id,
        fullName: user.name,
        email: user.email,
        phone: user.phone,
        city: user.city,
        country: user.country,
        marketingEmail: user.email,
        preferencesJson: JSON.stringify({ digestFrequency: 'weekly', language: 'en-IN' }),
        isAnonymized: false,
      },
    });

    await tx.dataStorageMapping.createMany({
      data: buildLineageMappings(user.id),
    });

    for (const tpl of DEFAULT_CONSENT_TEMPLATES) {
      await tx.consentRecord.upsert({
        where: { userId_purposeKey: { userId: user.id, purposeKey: tpl.purposeKey } },
        update: {
          status: tpl.status,
          grantedAt: tpl.status === 'GRANTED' ? now : null,
          withdrawnAt: tpl.status === 'GRANTED' ? null : now,
        },
        create: {
          userId: user.id,
          dataField: tpl.dataField,
          purpose: tpl.purpose,
          purposeKey: tpl.purposeKey,
          status: tpl.status,
          legalBasis: tpl.legalBasis,
          description: tpl.description,
          required: tpl.required,
          grantedAt: tpl.status === 'GRANTED' ? now : null,
          withdrawnAt: tpl.status === 'GRANTED' ? null : now,
        },
      });
    }

    await seedSyntheticUserLayer2(tx, user.id, user.city, now);
  });
}
