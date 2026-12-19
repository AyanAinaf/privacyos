import crypto from 'node:crypto';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export const GENESIS_HASH = '0'.repeat(64);

export function computeConsentEventHash(payload: {
  sequence: number;
  eventId: string;
  userId: string;
  dataField: string;
  purposeKey: string;
  previousState: string;
  newState: string;
  actorId: string;
  timestamp: string;
  previousHash: string;
}): string {
  const canonical = JSON.stringify({
    sequence: payload.sequence,
    eventId: payload.eventId,
    userId: payload.userId,
    dataField: payload.dataField,
    purposeKey: payload.purposeKey,
    previousState: payload.previousState,
    newState: payload.newState,
    actorId: payload.actorId,
    timestamp: payload.timestamp,
    previousHash: payload.previousHash,
  });
  return sha256(canonical);
}

export function computeAuditLogHash(payload: {
  sequence: number;
  eventId: string;
  category: string;
  action: string;
  actorId: string;
  actorRole: string;
  targetUserId: string | null;
  summary: string;
  metadataJson: string;
  timestamp: string;
  previousHash: string;
}): string {
  const canonical = JSON.stringify({
    sequence: payload.sequence,
    eventId: payload.eventId,
    category: payload.category,
    action: payload.action,
    actorId: payload.actorId,
    actorRole: payload.actorRole,
    targetUserId: payload.targetUserId,
    summary: payload.summary,
    metadataJson: payload.metadataJson,
    timestamp: payload.timestamp,
    previousHash: payload.previousHash,
  });
  return sha256(canonical);
}

export function computeCertificateHash(payload: {
  certificateId: string;
  userId: string;
  requestId: string;
  requestTimestamp: string;
  completionTimestamp: string;
  storageLocationsProcessedJson: string;
  status: string;
  verificationResultsJson: string;
}): string {
  return sha256(JSON.stringify(payload));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || !/^[0-9a-f]+$/i.test(keyHex) || keyHex.length % 2 !== 0) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function safeCompare(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export interface SessionTokenPayload {
  userId: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'USER';
  iat: number;
  exp: number;
  jti: string;
}

const TOKEN_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const revokedTokenIds = new Map<string, number>();

function pruneRevokedTokens(now = Date.now()): void {
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (now > exp) {
      revokedTokenIds.delete(jti);
    }
  }
}

export function issueSessionToken(user: {
  userId: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'USER';
}): string {
  const now = Date.now();
  pruneRevokedTokens(now);
  const payload: SessionTokenPayload = {
    ...user,
    iat: now,
    exp: now + TOKEN_TTL_MS,
    jti: crypto.randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  if (!safeCompare(sig, expectedSig)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    if (!payload.userId || !payload.role || !payload.exp || !payload.jti) return null;
    const now = Date.now();
    if (now > payload.exp) return null;
    if (revokedTokenIds.has(payload.jti)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  const payload = verifySessionToken(token);
  if (payload) {
    pruneRevokedTokens();
    revokedTokenIds.set(payload.jti, payload.exp);
  }
}
