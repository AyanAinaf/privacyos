import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { prisma } from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  safeCompare,
  issueSessionToken,
  revokeSessionToken,
  verifySessionToken,
} from './server/crypto.ts';
import {
  extractBearerToken,
  requireAuth,
  requireRole,
  requireSelfOrAdmin,
  enforceConsent,
} from './server/middleware.ts';
import {
  PRIMARY_SEED_USER_ID,
  appendAuditLog,
  appendConsentHistory,
  resetSyntheticUser402,
  seedDatabase,
} from './server/seedData.ts';
import {
  verifyConsentHashChain,
  verifyGlobalAuditHashChain,
} from './server/engines/auditEngine.ts';
import {
  discoverUserDataAcrossStores,
  executeErasureRequest,
  runRetentionSweep,
} from './server/engines/erasureEngine.ts';
import {
  buildIncidentReport,
  evaluateDatabaseAccessEvent,
} from './server/engines/breachEngine.ts';

const PORT = Number(process.env.PORT ?? 3000);
const ADMIN_PASSCODE_ENV_KEY = 'ADMIN_PASSCODE';
const ADMIN_HASH_SETTING_KEY = 'admin_claimed_password_hash';

function getEnvAdminPasscode(): string | null {
  const value = process.env[ADMIN_PASSCODE_ENV_KEY];
  return value && value.trim().length > 0 ? value.trim() : null;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Security response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const LOGIN_RATE_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILED_ATTEMPTS = 10;
const failedLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function getLoginRateKey(req: Request, email: string): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return `${ip}:${email}`;
}

function isLoginRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = failedLoginAttempts.get(key);
  if (!entry) return false;
  if (now > entry.resetAt) {
    failedLoginAttempts.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILED_ATTEMPTS;
}

function recordFailedLogin(key: string): void {
  const now = Date.now();
  for (const [k, v] of failedLoginAttempts.entries()) {
    if (now > v.resetAt) failedLoginAttempts.delete(k);
  }
  const existing = failedLoginAttempts.get(key);
  if (!existing || now > existing.resetAt) {
    failedLoginAttempts.set(key, { count: 1, resetAt: now + LOGIN_RATE_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function isPrismaNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === 'P2025';
}

// ============================================================================
// AUTHENTICATION & RBAC ROUTES
// ============================================================================

app.get('/api/auth/status', async (req, res) => {
  try {
    const envPasscode = getEnvAdminPasscode();
    const claimedSetting = await prisma.systemSetting.findUnique({
      where: { key: ADMIN_HASH_SETTING_KEY },
    });
    const adminConfigured = Boolean(envPasscode || claimedSetting?.value);

    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;

    res.json({
      adminConfigured,
      adminSource: envPasscode ? 'ENV' : claimedSetting?.value ? 'CLAIMED' : 'UNCONFIGURED',
      user: session
        ? {
            userId: session.userId,
            email: session.email,
            name: session.name,
            role: session.role,
          }
        : null,
    });
  } catch (err) {
    console.error('Auth status error:', err);
    res.status(500).json({ error: 'Unable to check authentication status.' });
  }
});

const ClaimAdminSchema = z.object({
  password: z.string().min(8, 'Administrator password must be at least 8 characters.').max(128),
});

app.post('/api/auth/admin/claim', async (req, res) => {
  try {
    const parsed = ClaimAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password.' });
      return;
    }

    if (getEnvAdminPasscode()) {
      res.status(409).json({
        error: 'Administrator passcode is managed by environment configuration and cannot be claimed.',
      });
      return;
    }

    const passwordHash = hashPassword(parsed.data.password);

    // Atomic one-time claim inside transaction to prevent race conditions
    const claimed = await prisma.$transaction(async (tx) => {
      const existing = await tx.systemSetting.findUnique({
        where: { key: ADMIN_HASH_SETTING_KEY },
      });
      if (existing?.value) {
        return false;
      }
      await tx.systemSetting.create({
        data: {
          key: ADMIN_HASH_SETTING_KEY,
          value: passwordHash,
        },
      });
      await tx.user.update({
        where: { id: 'admin_01' },
        data: { passwordHash },
      });
      return true;
    });

    if (!claimed) {
      res.status(409).json({ error: 'Administrator password has already been claimed. Please sign in.' });
      return;
    }

    await appendAuditLog(prisma, {
      category: 'AUTH',
      action: 'ADMIN_CREDENTIAL_CLAIMED',
      actorId: 'admin_01',
      actorRole: 'ADMIN',
      summary: 'Administrator claimed initial scrypt-hashed password and signed in',
    });

    const token = issueSessionToken({
      userId: 'admin_01',
      email: 'admin@privacyos.local',
      name: 'Privacy Officer',
      role: 'ADMIN',
    });

    res.status(201).json({
      token,
      user: {
        userId: 'admin_01',
        email: 'admin@privacyos.local',
        name: 'Privacy Officer',
        role: 'ADMIN',
      },
    });
  } catch (err) {
    console.error('Admin claim error:', err);
    res.status(500).json({ error: 'Unable to complete administrator setup.' });
  }
});

const LoginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email and password.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { password } = parsed.data;
    const rateKey = getLoginRateKey(req, email);

    if (isLoginRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    // Administrator authentication
    if (email === 'admin@privacyos.local') {
      const envPasscode = getEnvAdminPasscode();
      let valid = false;

      if (envPasscode) {
        // Configured environment passcode always overrides any claimed fallback hash
        valid = safeCompare(password, envPasscode);
      } else {
        const setting = await prisma.systemSetting.findUnique({
          where: { key: ADMIN_HASH_SETTING_KEY },
        });
        if (!setting?.value) {
          res.status(409).json({
            error: 'Administrator password has not been set yet. Use first-run setup to claim it.',
            requiresClaim: true,
          });
          return;
        }
        valid = verifyPassword(password, setting.value);
      }

      if (!valid) {
        recordFailedLogin(rateKey);
        await appendAuditLog(prisma, {
          category: 'AUTH',
          action: 'ADMIN_LOGIN_FAILED',
          actorId: 'unknown',
          actorRole: 'ANONYMOUS',
          summary: 'Failed administrator sign-in attempt',
        });
        res.status(401).json({ error: 'Invalid administrator credentials.' });
        return;
      }

      failedLoginAttempts.delete(rateKey);
      const token = issueSessionToken({
        userId: 'admin_01',
        email: 'admin@privacyos.local',
        name: 'Privacy Officer',
        role: 'ADMIN',
      });

      await appendAuditLog(prisma, {
        category: 'AUTH',
        action: 'ADMIN_LOGIN_SUCCEEDED',
        actorId: 'admin_01',
        actorRole: 'ADMIN',
        summary: 'Administrator signed in to PrivacyOS governance console',
      });

      res.json({
        token,
        user: {
          userId: 'admin_01',
          email: 'admin@privacyos.local',
          name: 'Privacy Officer',
          role: 'ADMIN',
        },
      });
      return;
    }

    // Standard user password login (if passwordHash set)
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      recordFailedLogin(rateKey);
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    failedLoginAttempts.delete(rateKey);

    const token = issueSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role === 'ADMIN' ? 'ADMIN' : 'USER',
    });

    res.json({
      token,
      user: {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role === 'ADMIN' ? 'ADMIN' : 'USER',
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication service error.' });
  }
});

// Scoped synthetic demo session for non-privileged seed user_402 only
app.post('/api/auth/demo-user', async (_req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: PRIMARY_SEED_USER_ID } });
    if (!user) {
      res.status(404).json({ error: 'Seed user user_402 not found.' });
      return;
    }

    const token = issueSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: 'USER',
    });

    await appendAuditLog(prisma, {
      category: 'AUTH',
      action: 'DEMO_USER_SESSION_ISSUED',
      actorId: user.id,
      actorRole: 'USER',
      targetUserId: user.id,
      summary: 'Opened Individual User Privacy Portal session for synthetic user_402',
    });

    res.json({
      token,
      user: {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: 'USER',
      },
    });
  } catch (err) {
    console.error('Demo user auth error:', err);
    res.status(500).json({ error: 'Unable to open demo user session.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    revokeSessionToken(token);
  }
  res.json({ ok: true });
});

// ============================================================================
// CORE MODULE 1: CONSENT ENGINE & REAL BACKEND ENFORCEMENT
// ============================================================================

app.get('/api/consents/verify-chain', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const tamperParam = req.query.simulateTamperSequence;
    const tamperSeq = tamperParam ? Number(tamperParam) : undefined;
    const result = await verifyConsentHashChain(
      prisma,
      tamperSeq && Number.isFinite(tamperSeq) ? tamperSeq : undefined
    );
    res.json(result);
  } catch (err) {
    console.error('Verify consent chain error:', err);
    res.status(500).json({ error: 'Failed to verify consent hash chain.' });
  }
});

app.get('/api/consents/:userId', requireAuth, requireSelfOrAdmin('userId'), async (req, res) => {
  try {
    const userId = String(req.params.userId);
    const records = await prisma.consentRecord.findMany({
      where: { userId },
      orderBy: [{ required: 'desc' }, { dataField: 'asc' }, { purpose: 'asc' }],
    });
    res.json({ userId, records });
  } catch (err) {
    console.error('Get consents error:', err);
    res.status(500).json({ error: 'Failed to fetch consent records.' });
  }
});

app.get('/api/consents/:userId/history', requireAuth, requireSelfOrAdmin('userId'), async (req, res) => {
  try {
    const userId = String(req.params.userId);
    const history = await prisma.consentHistoryEvent.findMany({
      where: { userId },
      orderBy: { sequence: 'desc' },
    });
    res.json({ userId, history });
  } catch (err) {
    console.error('Get consent history error:', err);
    res.status(500).json({ error: 'Failed to fetch consent history.' });
  }
});

const ConsentUpdateSchema = z.object({
  purposeKey: z.string().min(1).max(80),
  status: z.enum(['GRANTED', 'WITHDRAWN', 'DENIED']),
  reason: z.string().max(240).optional(),
});

app.post('/api/consents/:userId/update', requireAuth, requireSelfOrAdmin('userId'), async (req, res) => {
  try {
    const userId = String(req.params.userId);
    const parsed = ConsentUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid consent update.' });
      return;
    }

    const { purposeKey, status, reason } = parsed.data;
    const existing = await prisma.consentRecord.findUnique({
      where: { userId_purposeKey: { userId, purposeKey } },
    });

    if (!existing) {
      res.status(404).json({ error: 'Consent purpose record not found.' });
      return;
    }

    if (existing.required && status !== 'GRANTED') {
      res.status(400).json({
        error: `${existing.dataField} / ${existing.purpose} is required for core account operation and cannot be withdrawn without requesting account erasure.`,
      });
      return;
    }

    if (status === 'GRANTED' && !existing.required) {
      const targetUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { isAnonymized: true },
      });
      if (targetUser?.isAnonymized) {
        res.status(409).json({
          error: 'Cannot grant optional consent after personal data has been erased or anonymized.',
        });
        return;
      }
    }

    const now = new Date();
    const updated = await prisma.consentRecord.update({
      where: { id: existing.id },
      data: {
        status,
        grantedAt: status === 'GRANTED' ? now : existing.grantedAt,
        withdrawnAt: status !== 'GRANTED' ? now : null,
      },
    });

    const historyEvent = await appendConsentHistory(prisma, {
      userId,
      dataField: existing.dataField,
      purpose: existing.purpose,
      purposeKey: existing.purposeKey,
      previousState: existing.status,
      newState: status,
      actorId: req.user!.userId,
      reason:
        reason?.trim() ||
        (status === 'GRANTED'
          ? 'User granted explicit purpose consent'
          : 'User withdrew explicit purpose consent'),
      timestamp: now,
    });

    await appendAuditLog(prisma, {
      category: 'CONSENT',
      action: status === 'GRANTED' ? 'CONSENT_GRANTED' : 'CONSENT_WITHDRAWN',
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      targetUserId: userId,
      summary: `${status === 'GRANTED' ? 'Granted' : 'Withdrew'} consent for ${existing.dataField} / ${existing.purpose} (${userId})`,
      metadata: {
        purposeKey,
        previousState: existing.status,
        newState: status,
        consentEventId: historyEvent.eventId,
      },
      timestamp: now,
    });

    res.json({ consent: updated, historyEvent });
  } catch (err) {
    console.error('Update consent error:', err);
    res.status(500).json({ error: 'Failed to update consent record.' });
  }
});

// Enforced downstream application endpoints — genuinely blocked when consent is withdrawn!
const MarketingEmailSchema = z.object({
  userId: z.string().optional(),
  campaign: z.string().min(1).max(120).optional(),
  subject: z.string().min(1).max(200).optional(),
});

app.post(
  '/api/marketing/send-email',
  requireAuth,
  enforceConsent('email_marketing', 'EMAIL'),
  async (req, res) => {
    try {
      const parsed = MarketingEmailSchema.safeParse(req.body ?? {});
      const targetUserId =
        req.user?.role === 'ADMIN' ? String(parsed.data?.userId ?? PRIMARY_SEED_USER_ID) : req.user!.userId;
      const campaign = parsed.data?.campaign ?? 'Seasonal Product Update';
      const subject = parsed.data?.subject ?? 'New features waiting for you';

      const log = await prisma.marketingDispatchLog.create({
        data: {
          userId: targetUserId,
          channel: 'EMAIL',
          campaign,
          subject,
          status: 'SENT',
          reason: 'Verified active consent for Email / Marketing',
        },
      });

      await appendAuditLog(prisma, {
        category: 'CONSENT',
        action: 'MARKETING_EMAIL_SENT',
        actorId: req.user!.userId,
        actorRole: req.user!.role,
        targetUserId,
        summary: `Dispatched marketing email "${campaign}" to ${targetUserId} after consent verification`,
        metadata: { dispatchId: log.id, purposeKey: 'email_marketing' },
      });

      res.json({
        blocked: false,
        status: 'SENT',
        message: `Marketing email dispatched to ${targetUserId} (active consent verified).`,
        dispatch: log,
      });
    } catch (err) {
      console.error('Marketing email error:', err);
      res.status(500).json({ error: 'Unable to dispatch marketing email.' });
    }
  }
);

const PromoSmsSchema = z.object({
  userId: z.string().min(1).max(80).optional(),
  campaign: z.string().min(1).max(120).optional(),
  subject: z.string().min(1).max(200).optional(),
});

app.post(
  '/api/promotions/send-sms',
  requireAuth,
  enforceConsent('phone_promotions', 'SMS'),
  async (req, res) => {
    try {
      const parsed = PromoSmsSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid SMS dispatch payload.' });
        return;
      }
      const targetUserId =
        req.user?.role === 'ADMIN' ? String(parsed.data.userId ?? PRIMARY_SEED_USER_ID) : req.user!.userId;
      const log = await prisma.marketingDispatchLog.create({
        data: {
          userId: targetUserId,
          channel: 'SMS',
          campaign: parsed.data.campaign ?? 'Flash Discount Alert',
          subject: parsed.data.subject ?? 'SMS promotional offer',
          status: 'SENT',
          reason: 'Verified active consent for Phone / Promotional Messages',
        },
      });

      res.json({
        blocked: false,
        status: 'SENT',
        message: `Promotional SMS dispatched to ${targetUserId} (active consent verified).`,
        dispatch: log,
      });
    } catch (err) {
      console.error('SMS promo error:', err);
      res.status(500).json({ error: 'Unable to dispatch promotional SMS.' });
    }
  }
);

const LocationQuerySchema = z.object({
  userId: z.string().min(1).max(80).optional(),
});

app.post(
  '/api/location/query',
  requireAuth,
  enforceConsent('location_services', 'LOCATION'),
  async (req, res) => {
    try {
      const parsed = LocationQuerySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid location query payload.' });
        return;
      }
      const targetUserId =
        req.user?.role === 'ADMIN' ? String(parsed.data.userId ?? PRIMARY_SEED_USER_ID) : req.user!.userId;
      const profile = await prisma.userProfile.findUnique({ where: { userId: targetUserId } });
      const log = await prisma.marketingDispatchLog.create({
        data: {
          userId: targetUserId,
          channel: 'LOCATION',
          campaign: 'Regional Lookup',
          subject: 'Location-based recommendation query',
          status: 'SENT',
          reason: 'Verified active consent for Location / Location-based Services',
        },
      });

      res.json({
        blocked: false,
        status: 'SENT',
        message: `Location lookup permitted for ${targetUserId}.`,
        location: profile?.city ? `${profile.city}, ${profile.country}` : 'Unavailable',
        dispatch: log,
      });
    } catch (err) {
      console.error('Location query error:', err);
      res.status(500).json({ error: 'Unable to perform location lookup.' });
    }
  }
);

const AnalyticsTrackSchema = z.object({
  userId: z.string().min(1).max(80).optional(),
  eventName: z.string().min(1).max(80).optional(),
});

app.post(
  '/api/analytics/track',
  requireAuth,
  enforceConsent('activity_analytics', 'ANALYTICS'),
  async (req, res) => {
    try {
      const parsed = AnalyticsTrackSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid analytics tracking payload.' });
        return;
      }
      const targetUserId =
        req.user?.role === 'ADMIN' ? String(parsed.data.userId ?? PRIMARY_SEED_USER_ID) : req.user!.userId;
      const eventName = parsed.data.eventName ?? 'consent_check_event';
      const record = await prisma.analyticsRecord.create({
        data: {
          userId: targetUserId,
          eventName,
          category: 'governance',
          sessionRef: `sess_${crypto.randomBytes(3).toString('hex')}`,
          durationMs: 1200,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });
      await prisma.marketingDispatchLog.create({
        data: {
          userId: targetUserId,
          channel: 'ANALYTICS',
          campaign: 'Product Telemetry',
          subject: eventName,
          status: 'SENT',
          reason: 'Verified active consent for Activity Data / Analytics',
        },
      });

      res.json({
        blocked: false,
        status: 'SENT',
        message: `Analytics event "${eventName}" recorded for ${targetUserId}.`,
        record,
      });
    } catch (err) {
      console.error('Analytics track error:', err);
      res.status(500).json({ error: 'Unable to record analytics event.' });
    }
  }
);

app.get('/api/marketing/logs', requireAuth, async (req, res) => {
  try {
    const filterUserId =
      req.user?.role === 'ADMIN'
        ? req.query.userId
          ? String(req.query.userId)
          : undefined
        : req.user!.userId;

    const logs = await prisma.marketingDispatchLog.findMany({
      where: filterUserId ? { userId: filterUserId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    res.json({ logs });
  } catch (err) {
    console.error('Marketing logs error:', err);
    res.status(500).json({ error: 'Unable to fetch enforcement logs.' });
  }
});

// ============================================================================
// CORE MODULE 2: DATA ERASURE, LINEAGE & RETENTION ENGINE
// ============================================================================

app.get('/api/erasure/discover/:userId', requireAuth, requireSelfOrAdmin('userId'), async (req, res) => {
  try {
    const userId = String(req.params.userId);
    const discovery = await discoverUserDataAcrossStores(prisma, userId);
    res.json(discovery);
  } catch (err) {
    console.error('Discovery error:', err);
    res.status(404).json({ error: 'Unable to discover storage locations for user.' });
  }
});

const CreateErasureSchema = z.object({
  userId: z.string().min(1).max(80).optional(),
  reason: z.string().max(240).optional(),
});

app.post('/api/erasure/request', requireAuth, async (req, res) => {
  try {
    const parsed = CreateErasureSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid erasure request payload.' });
      return;
    }

    const userId =
      req.user!.role === 'ADMIN' ? parsed.data.userId ?? PRIMARY_SEED_USER_ID : req.user!.userId;
    const discovery = await discoverUserDataAcrossStores(prisma, userId);

    const requestId = `erq_${new Date().getFullYear()}_${crypto.randomBytes(3).toString('hex')}`;
    const erasureRequest = await prisma.erasureRequest.create({
      data: {
        requestId,
        userId,
        status: 'DISCOVERED',
        requestType: 'USER_REQUEST',
        reason: parsed.data.reason?.trim() || 'Right to erasure request',
        discoveredLocationsJson: JSON.stringify(discovery.locations),
        summaryJson: JSON.stringify({ totalDiscoveredRecords: discovery.totalRecords }),
      },
    });

    await appendAuditLog(prisma, {
      category: 'ERASURE',
      action: 'ERASURE_REQUEST_CREATED',
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      targetUserId: userId,
      summary: `Created erasure request ${requestId} and discovered ${discovery.totalRecords} record(s) across 2 storage layers`,
      metadata: { requestId, totalRecords: discovery.totalRecords },
    });

    res.status(201).json({ request: erasureRequest, discovery });
  } catch (err) {
    console.error('Create erasure request error:', err);
    res.status(500).json({ error: 'Failed to create erasure request.' });
  }
});

app.post('/api/erasure/execute/:requestId', requireAuth, async (req, res) => {
  try {
    const requestId = String(req.params.requestId);
    const existing = await prisma.erasureRequest.findUnique({ where: { requestId } });
    if (!existing) {
      res.status(404).json({ error: 'Erasure request not found.' });
      return;
    }
    if (req.user!.role !== 'ADMIN' && existing.userId !== req.user!.userId) {
      res.status(403).json({ error: 'You may only execute your own erasure request.' });
      return;
    }

    const result = await executeErasureRequest(
      prisma,
      requestId,
      req.user!.userId,
      req.user!.role
    );
    res.json(result);
  } catch (err) {
    console.error('Execute erasure error:', err);
    res.status(500).json({ error: 'Failed to execute cross-storage erasure.' });
  }
});

app.get('/api/erasure/requests', requireAuth, async (req, res) => {
  try {
    const whereClause = req.user!.role === 'ADMIN' ? undefined : { userId: req.user!.userId };
    const requests = await prisma.erasureRequest.findMany({
      where: whereClause,
      orderBy: { requestedAt: 'desc' },
      include: { certificate: true },
    });
    res.json({ requests });
  } catch (err) {
    console.error('List erasure requests error:', err);
    res.status(500).json({ error: 'Failed to load erasure requests.' });
  }
});

app.get('/api/erasure/certificates', requireAuth, async (req, res) => {
  try {
    const whereClause = req.user!.role === 'ADMIN' ? undefined : { userId: req.user!.userId };
    const certificates = await prisma.erasureCertificate.findMany({
      where: whereClause,
      orderBy: { completionTimestamp: 'desc' },
    });
    res.json({ certificates });
  } catch (err) {
    console.error('List certificates error:', err);
    res.status(500).json({ error: 'Failed to load erasure certificates.' });
  }
});

app.get('/api/erasure/certificates/:certificateId', requireAuth, async (req, res) => {
  try {
    const certificateId = String(req.params.certificateId);
    const cert = await prisma.erasureCertificate.findUnique({ where: { certificateId } });
    if (!cert) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }
    if (req.user!.role !== 'ADMIN' && cert.userId !== req.user!.userId) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    res.json({ certificate: cert });
  } catch (err) {
    console.error('Get certificate error:', err);
    res.status(500).json({ error: 'Failed to load certificate.' });
  }
});

// Retention policies & simulation
app.get('/api/retention/policies', requireAuth, async (req, res) => {
  try {
    const policies = await prisma.retentionPolicy.findMany({ orderBy: { retentionDays: 'asc' } });
    const notifications = await prisma.retentionNotification.findMany({
      where: req.user!.role === 'ADMIN' ? undefined : { userId: req.user!.userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    res.json({ policies, notifications });
  } catch (err) {
    console.error('Get retention policies error:', err);
    res.status(500).json({ error: 'Failed to load retention policies.' });
  }
});

const UpdateRetentionPolicySchema = z.object({
  retentionDays: z.number().int().min(1).max(3650).optional(),
  advanceNoticeDays: z.number().int().min(1).max(90).optional(),
  action: z.enum(['DELETE', 'ANONYMIZE']).optional(),
  enabled: z.boolean().optional(),
});

app.patch('/api/retention/policies/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const parsed = UpdateRetentionPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid retention policy configuration.' });
      return;
    }
    const id = String(req.params.id);
    const existing = await prisma.retentionPolicy.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Retention policy not found.' });
      return;
    }
    const nextRetention = parsed.data.retentionDays ?? existing.retentionDays;
    const nextNotice = parsed.data.advanceNoticeDays ?? existing.advanceNoticeDays;
    if (nextNotice >= nextRetention) {
      res.status(400).json({ error: 'Advance notice days must be less than the retention window.' });
      return;
    }
    const updated = await prisma.retentionPolicy.update({
      where: { id },
      data: parsed.data,
    });
    await appendAuditLog(prisma, {
      category: 'RETENTION',
      action: 'RETENTION_POLICY_UPDATED',
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      summary: `Updated retention policy "${updated.dataCategory}" to ${updated.retentionDays} days (${updated.action})`,
      metadata: { policyId: updated.id, ...parsed.data },
    });
    res.json({ policy: updated });
  } catch (err) {
    if (isPrismaNotFound(err)) {
      res.status(404).json({ error: 'Retention policy not found.' });
      return;
    }
    console.error('Update policy error:', err);
    res.status(500).json({ error: 'Failed to update retention policy.' });
  }
});

const SimulateRetentionSchema = z.object({
  advanceDays: z.number().int().min(1).max(365).optional(),
  executeExpired: z.boolean().optional(),
});

app.post('/api/retention/simulate-timeline', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const parsed = SimulateRetentionSchema.safeParse(req.body ?? {});
    const advanceDays = parsed.data?.advanceDays ?? 8;
    const executeExpired = parsed.data?.executeExpired ?? true;

    const result = await runRetentionSweep(prisma, {
      advanceDays,
      isSimulated: true,
      executeExpired,
      actorId: req.user!.userId,
      actorRole: req.user!.role,
    });
    res.json(result);
  } catch (err) {
    console.error('Simulate retention error:', err);
    res.status(500).json({ error: 'Failed to simulate retention timeline.' });
  }
});

app.post('/api/retention/run-now', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const result = await runRetentionSweep(prisma, {
      advanceDays: 0,
      isSimulated: false,
      executeExpired: true,
      actorId: req.user!.userId,
      actorRole: req.user!.role,
    });
    res.json(result);
  } catch (err) {
    console.error('Run retention error:', err);
    res.status(500).json({ error: 'Failed to run retention job.' });
  }
});

app.post('/api/admin/demo/reset-user', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    await resetSyntheticUser402(prisma);
    await appendAuditLog(prisma, {
      category: 'SYSTEM',
      action: 'DEMO_USER_RESTORED',
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      targetUserId: PRIMARY_SEED_USER_ID,
      summary: 'Restored synthetic demonstration records for user_402 across Layer 1 & Layer 2',
    });
    res.json({ ok: true, message: 'Synthetic user_402 data restored for demonstration.' });
  } catch (err) {
    console.error('Reset demo user error:', err);
    res.status(500).json({ error: 'Failed to restore synthetic user data.' });
  }
});

// ============================================================================
// CORE MODULE 3: BREACH DETECTION & INVESTIGATION ENGINE
// ============================================================================

app.get('/api/security/events', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const events = await prisma.securityEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ events });
  } catch (err) {
    console.error('Get security events error:', err);
    res.status(500).json({ error: 'Failed to load security events.' });
  }
});

app.get('/api/security/incidents', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const incidents = await prisma.breachIncident.findMany({
      orderBy: { detectedAt: 'desc' },
      include: { securityEvent: true },
    });
    res.json({ incidents });
  } catch (err) {
    console.error('Get incidents error:', err);
    res.status(500).json({ error: 'Failed to load security incidents.' });
  }
});

const UpdateIncidentSchema = z.object({
  mitigationStatus: z.enum(['CONTAINED', 'INVESTIGATING', 'RESOLVED']),
  notes: z.string().max(1000).optional(),
});

app.patch('/api/security/incidents/:incidentId', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const incidentId = String(req.params.incidentId);
    const parsed = UpdateIncidentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid incident update.' });
      return;
    }

    const updated = await prisma.breachIncident.update({
      where: { incidentId },
      data: {
        mitigationStatus: parsed.data.mitigationStatus,
        notes: parsed.data.notes ?? undefined,
        resolvedAt: parsed.data.mitigationStatus === 'RESOLVED' ? new Date() : null,
      },
    });

    await appendAuditLog(prisma, {
      category: 'SECURITY',
      action: 'INCIDENT_STATUS_UPDATED',
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      summary: `Updated incident ${incidentId} mitigation status to ${updated.mitigationStatus}`,
      metadata: { incidentId, mitigationStatus: updated.mitigationStatus },
    });

    res.json({ incident: updated });
  } catch (err) {
    if (isPrismaNotFound(err)) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    console.error('Update incident error:', err);
    res.status(500).json({ error: 'Failed to update incident.' });
  }
});

app.get('/api/security/incidents/:incidentId/report', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const incidentId = String(req.params.incidentId);
    const incident = await prisma.breachIncident.findUnique({
      where: { incidentId },
      include: { securityEvent: true },
    });
    if (!incident) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    const report = buildIncidentReport(incident, incident.securityEvent);
    res.json(report);
  } catch (err) {
    console.error('Incident report error:', err);
    res.status(500).json({ error: 'Failed to generate incident report draft.' });
  }
});

app.post('/api/security/simulate-breach', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const result = await evaluateDatabaseAccessEvent(prisma, {
      actorId: 'external_export_svc_unauth',
      actorRole: 'EXTERNAL_SERVICE',
      endpoint: '/api/internal/export/users-csv',
      targetTable: 'users',
      requestedFields: ['name', 'email', 'phone', 'location', 'marketingEmail'],
      eventType: 'BULK_EXPORT',
      maxRows: 10,
    });
    res.status(201).json(result);
  } catch (err) {
    console.error('Simulate breach error:', err);
    res.status(500).json({ error: 'Failed to run breach simulation.' });
  }
});

const TestQuerySchema = z.object({
  actorId: z.string().min(1).max(80).optional(),
  eventType: z.enum(['BULK_EXPORT', 'DATABASE_ACCESS', 'UNAUTHORIZED_FIELD_ACCESS', 'REPEATED_ACCESS']),
  requestedFields: z.array(z.string().min(1).max(40)).min(1).max(8),
  maxRows: z.number().int().min(1).max(10).optional(),
});

app.post('/api/security/test-query', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const parsed = TestQuerySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid query test payload.' });
      return;
    }
    const result = await evaluateDatabaseAccessEvent(prisma, {
      actorId: parsed.data.actorId ?? 'admin_rule_tester',
      actorRole: 'EXTERNAL_SERVICE',
      endpoint: '/api/data/query-simulator',
      targetTable: 'users',
      requestedFields: parsed.data.requestedFields,
      eventType: parsed.data.eventType,
      maxRows: parsed.data.maxRows ?? 4,
    });
    res.json(result);
  } catch (err) {
    console.error('Test query error:', err);
    res.status(500).json({ error: 'Failed to evaluate test query.' });
  }
});

// ============================================================================
// DASHBOARD OVERVIEW, AUDIT LOGS & USER PORTAL SUMMARY
// ============================================================================

app.get('/api/admin/overview', requireAuth, requireRole('ADMIN'), async (_req, res) => {
  try {
    const [
      totalUsers,
      totalProfiles,
      anonymizedUsers,
      consents,
      erasureRequests,
      openErasureRequestsCount,
      certificatesCount,
      incidents,
      openIncidentsCount,
      totalIncidentsCount,
      securityEventsAllowedCount,
      securityEventsBlockedCount,
      auditLogsCount,
      blockedMarketingCount,
      sentMarketingCount,
      layer2Counts,
      recentAuditLogs,
      consentChain,
      auditChain,
      users,
    ] = await Promise.all([
      prisma.user.count({ where: { role: 'USER' } }),
      prisma.userProfile.count(),
      prisma.user.count({ where: { role: 'USER', isAnonymized: true } }),
      prisma.consentRecord.findMany({ orderBy: { updatedAt: 'desc' } }),
      prisma.erasureRequest.findMany({ orderBy: { requestedAt: 'desc' }, take: 5 }),
      prisma.erasureRequest.count({ where: { status: { not: 'COMPLETED' } } }),
      prisma.erasureCertificate.count(),
      prisma.breachIncident.findMany({ orderBy: { detectedAt: 'desc' }, take: 5 }),
      prisma.breachIncident.count({ where: { mitigationStatus: { not: 'RESOLVED' } } }),
      prisma.breachIncident.count(),
      prisma.securityEvent.count({ where: { outcome: 'ALLOWED' } }),
      prisma.securityEvent.count({ where: { outcome: 'BLOCKED' } }),
      prisma.auditLog.count(),
      prisma.marketingDispatchLog.count({ where: { status: 'BLOCKED_BY_CONSENT' } }),
      prisma.marketingDispatchLog.count({ where: { status: 'SENT' } }),
      Promise.all([
        prisma.userActivityRecord.count(),
        prisma.loginHistory.count(),
        prisma.analyticsRecord.count(),
      ]),
      prisma.auditLog.findMany({ orderBy: { sequence: 'desc' }, take: 10 }),
      verifyConsentHashChain(prisma),
      verifyGlobalAuditHashChain(prisma),
      prisma.user.findMany({
        where: { role: 'USER' },
        select: {
          id: true,
          name: true,
          email: true,
          isAnonymized: true,
          updatedAt: true,
          _count: { select: { consentRecords: true, erasureRequests: true } },
        },
        orderBy: { id: 'asc' },
      }),
    ]);

    const consentStatusCounts = consents.reduce(
      (acc, r) => {
        if (r.status === 'GRANTED') acc.granted += 1;
        else if (r.status === 'WITHDRAWN') acc.withdrawn += 1;
        else acc.denied += 1;
        return acc;
      },
      { granted: 0, denied: 0, withdrawn: 0 }
    );

    const consentByPurposeMap = new Map<string, { purpose: string; granted: number; denied: number; withdrawn: number }>();
    for (const r of consents) {
      const label = `${r.dataField}: ${r.purpose}`;
      const entry = consentByPurposeMap.get(label) ?? { purpose: label, granted: 0, denied: 0, withdrawn: 0 };
      if (r.status === 'GRANTED') entry.granted += 1;
      else if (r.status === 'WITHDRAWN') entry.withdrawn += 1;
      else entry.denied += 1;
      consentByPurposeMap.set(label, entry);
    }

    const securityOutcomeBreakdown = [
      {
        name: 'Allowed',
        count: securityEventsAllowedCount,
      },
      {
        name: 'Blocked',
        count: securityEventsBlockedCount,
      },
    ];

    res.json({
      metrics: {
        totalUsers,
        activeUsers: totalUsers - anonymizedUsers,
        anonymizedUsers,
        totalConsents: consents.length,
        grantedConsents: consentStatusCounts.granted,
        deniedConsents: consentStatusCounts.denied + consentStatusCounts.withdrawn,
        openErasureRequests: openErasureRequestsCount,
        completedCertificates: certificatesCount,
        openIncidents: openIncidentsCount,
        totalIncidents: totalIncidentsCount,
        auditLogsCount,
        blockedMarketingCount,
        sentMarketingCount,
      },
      storageLayers: {
        layer1Records: totalUsers + totalProfiles,
        layer2Activity: layer2Counts[0],
        layer2Logins: layer2Counts[1],
        layer2Analytics: layer2Counts[2],
      },
      systemHealth: {
        database: 'SQLite (Prisma ORM) · Connected',
        consentChainValid: consentChain.valid,
        auditChainValid: auditChain.valid,
        retentionScheduler: 'Active (60s interval)',
      },
      charts: {
        consentByPurpose: Array.from(consentByPurposeMap.values()),
        consentStatus: [
          { name: 'Granted', value: consentStatusCounts.granted },
          { name: 'Denied', value: consentStatusCounts.denied },
          { name: 'Withdrawn', value: consentStatusCounts.withdrawn },
        ],
        securityOutcomeBreakdown,
        enforcementBreakdown: [
          { name: 'Blocked by Consent', count: blockedMarketingCount },
          { name: 'Authorized Dispatch', count: sentMarketingCount },
        ],
      },
      recentIncidents: incidents,
      recentErasureRequests: erasureRequests,
      recentAuditLogs,
      users,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
});

const ALLOWED_AUDIT_CATEGORIES = new Set(['CONSENT', 'ERASURE', 'RETENTION', 'SECURITY', 'AUTH', 'SYSTEM']);

app.get('/api/audit-logs', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const rawCat = req.query.category ? String(req.query.category).toUpperCase() : undefined;
    if (rawCat && rawCat !== 'ALL' && !ALLOWED_AUDIT_CATEGORIES.has(rawCat)) {
      res.status(400).json({ error: 'Invalid audit category filter.' });
      return;
    }
    const logs = await prisma.auditLog.findMany({
      where: rawCat && rawCat !== 'ALL' ? { category: rawCat } : undefined,
      orderBy: { sequence: 'desc' },
      take: 150,
    });
    res.json({ logs });
  } catch (err) {
    console.error('Audit logs error:', err);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

app.get('/api/audit-logs/verify', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const tamperParam = req.query.simulateTamperSequence;
    const tamperSeq = tamperParam ? Number(tamperParam) : undefined;
    const result = await verifyGlobalAuditHashChain(
      prisma,
      tamperSeq && Number.isFinite(tamperSeq) ? tamperSeq : undefined
    );
    res.json(result);
  } catch (err) {
    console.error('Verify audit chain error:', err);
    res.status(500).json({ error: 'Failed to verify global audit hash chain.' });
  }
});

app.get('/api/portal/summary', requireAuth, async (req, res) => {
  try {
    const userId =
      req.user!.role === 'ADMIN'
        ? String(req.query.userId ?? PRIMARY_SEED_USER_ID)
        : req.user!.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        location: true,
        role: true,
        isAnonymized: true,
        anonymizedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const isAdmin = req.user!.role === 'ADMIN';

    const [
      profile,
      consents,
      consentHistory,
      discovery,
      erasureRequests,
      certificates,
      marketingLogs,
      retentionNotices,
      rawAuditLogs,
    ] = await Promise.all([
      prisma.userProfile.findUnique({ where: { userId } }),
      prisma.consentRecord.findMany({
        where: { userId },
        orderBy: [{ required: 'desc' }, { dataField: 'asc' }],
      }),
      prisma.consentHistoryEvent.findMany({
        where: { userId },
        orderBy: { sequence: 'desc' },
        take: 30,
      }),
      discoverUserDataAcrossStores(prisma, userId),
      prisma.erasureRequest.findMany({
        where: { userId },
        orderBy: { requestedAt: 'desc' },
        include: { certificate: true },
      }),
      prisma.erasureCertificate.findMany({
        where: { userId },
        orderBy: { completionTimestamp: 'desc' },
      }),
      prisma.marketingDispatchLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      prisma.retentionNotification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      prisma.auditLog.findMany({
        where: isAdmin
          ? { targetUserId: userId }
          : { targetUserId: userId, category: { not: 'SECURITY' } },
        orderBy: { sequence: 'desc' },
        take: 25,
      }),
    ]);

    const auditLogs = isAdmin
      ? rawAuditLogs
      : rawAuditLogs.map((log) => ({ ...log, metadataJson: '{}' }));

    res.json({
      user,
      profile,
      consents,
      consentHistory,
      discovery,
      erasureRequests,
      certificates,
      marketingLogs,
      retentionNotices,
      auditLogs,
    });
  } catch (err) {
    console.error('Portal summary error:', err);
    res.status(500).json({ error: 'Failed to load privacy portal summary.' });
  }
});

// Express JSON error guard for malformed payloads
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }
  console.error('API error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

// ============================================================================
// SERVER BOOTSTRAP (Vite Dev Middleware or Production Static Dist)
// ============================================================================

async function startServer() {
  await prisma.$queryRaw`SELECT 1`;
  await seedDatabase(prisma);

  const dbScheme = process.env.DATABASE_URL?.startsWith('file:')
    ? 'sqlite'
    : process.env.DATABASE_URL
      ? 'configured'
      : 'missing';
  const adminEnvConfigured = Boolean(getEnvAdminPasscode());
  console.log(
    `PrivacyOS env check · DATABASE_URL=${dbScheme} · ADMIN_PASSCODE=${adminEnvConfigured ? 'env' : 'unset'}`
  );

  // Background retention scheduler (checks every 60s for genuinely expired records)
  const retentionTimer = setInterval(() => {
    runRetentionSweep(prisma, {
      advanceDays: 0,
      isSimulated: false,
      executeExpired: true,
      actorId: 'retention_scheduler',
      actorRole: 'SYSTEM',
    }).catch((err) => {
      console.error('Background retention sweep failed:', err);
    });
  }, 60_000);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`PrivacyOS server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async () => {
    clearInterval(retentionTimer);
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start PrivacyOS server:', err);
  process.exit(1);
});
