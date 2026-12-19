import type { Request, Response, NextFunction } from 'express';
import { prisma } from './db.ts';
import { verifySessionToken, type SessionTokenPayload } from './crypto.ts';
import { appendAuditLog } from './seedData.ts';

declare global {
  namespace Express {
    interface Request {
      user?: SessionTokenPayload;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = payload;
  next();
}

export function requireRole(role: 'ADMIN' | 'USER') {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role !== role) {
      res.status(403).json({
        error: `Access denied. ${role} permissions are required for this endpoint.`,
      });
      return;
    }
    next();
  };
}

export function requireSelfOrAdmin(paramName = 'userId') {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const targetUserId = String(req.params[paramName] ?? req.body?.userId ?? '');
    if (req.user.role === 'ADMIN' || req.user.userId === targetUserId) {
      next();
      return;
    }
    res.status(403).json({
      error: 'Access denied. You may only access your own privacy records.',
    });
  };
}

/**
 * Middleware-based backend consent enforcement.
 * Checks the database ConsentRecord for the requested userId + purposeKey before allowing
 * downstream application endpoints (marketing emails, SMS promotions, location lookup, analytics).
 */
export function enforceConsent(purposeKey: string, channel: 'EMAIL' | 'SMS' | 'LOCATION' | 'ANALYTICS') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const targetUserId =
      req.user?.role === 'ADMIN'
        ? String(req.body?.userId ?? req.query?.userId ?? 'user_402')
        : req.user?.userId;

    if (!targetUserId) {
      res.status(400).json({ error: 'Missing target user ID for consent verification.' });
      return;
    }

    try {
      const user = await prisma.user.findUnique({ where: { id: targetUserId } });
      if (!user) {
        res.status(404).json({ error: 'Target user not found.' });
        return;
      }

      if (user.isAnonymized && channel !== 'ANALYTICS') {
        await prisma.marketingDispatchLog.create({
          data: {
            userId: targetUserId,
            channel,
            campaign: String(req.body?.campaign ?? `${channel} operation`),
            subject: String(req.body?.subject ?? 'Blocked post-erasure request'),
            status: 'BLOCKED_BY_CONSENT',
            reason: 'User personal data has been erased/anonymized',
          },
        });
        res.status(403).json({
          blocked: true,
          purposeKey,
          channel,
          status: 'USER_ERASED',
          reason: `Operation blocked: personal contact records for ${targetUserId} were erased or anonymized.`,
        });
        return;
      }

      const consent = await prisma.consentRecord.findUnique({
        where: {
          userId_purposeKey: {
            userId: targetUserId,
            purposeKey,
          },
        },
      });

      if (!consent || consent.status !== 'GRANTED') {
        const currentStatus = consent?.status ?? 'DENIED';
        const reason = consent
          ? `Consent ${currentStatus.toLowerCase()} for ${consent.dataField} / ${consent.purpose}`
          : `No active consent record for purpose "${purposeKey}"`;

        await prisma.marketingDispatchLog.create({
          data: {
            userId: targetUserId,
            channel,
            campaign: String(req.body?.campaign ?? `${channel} Dispatch`),
            subject: String(req.body?.subject ?? `Enforcement check (${purposeKey})`),
            status: 'BLOCKED_BY_CONSENT',
            reason,
          },
        });

        await appendAuditLog(prisma, {
          category: 'CONSENT',
          action: `${channel}_ENDPOINT_BLOCKED`,
          actorId: req.user?.userId ?? 'consent_middleware',
          actorRole: req.user?.role ?? 'SYSTEM',
          targetUserId,
          summary: `Blocked ${channel.toLowerCase()} request for ${targetUserId}: ${reason}`,
          metadata: { purposeKey, channel, consentStatus: currentStatus },
        });

        res.status(403).json({
          blocked: true,
          purposeKey,
          channel,
          consentStatus: currentStatus,
          reason,
          message: `Backend middleware rejected this ${channel.toLowerCase()} operation because consent is ${currentStatus.toLowerCase()}.`,
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
