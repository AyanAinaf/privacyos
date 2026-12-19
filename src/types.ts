export type UserRole = 'ADMIN' | 'USER';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthStatus {
  adminConfigured: boolean;
  adminSource: 'ENV' | 'CLAIMED' | 'UNCONFIGURED';
  user: AuthUser | null;
}

export interface ConsentRecord {
  id: string;
  userId: string;
  dataField: string;
  purpose: string;
  purposeKey: string;
  status: 'GRANTED' | 'DENIED' | 'WITHDRAWN';
  legalBasis: string;
  description: string;
  required: boolean;
  grantedAt: string | null;
  withdrawnAt: string | null;
  updatedAt: string;
}

export interface ConsentHistoryEvent {
  id: string;
  sequence: number;
  eventId: string;
  userId: string;
  dataField: string;
  purpose: string;
  purposeKey: string;
  previousState: string;
  newState: string;
  actorId: string;
  reason: string;
  timestamp: string;
  previousHash: string;
  currentHash: string;
}

export interface MarketingDispatchLog {
  id: string;
  userId: string;
  channel: string;
  campaign: string;
  subject: string;
  status: 'SENT' | 'BLOCKED_BY_CONSENT';
  reason: string;
  createdAt: string;
}

export interface DiscoveredStorageItem {
  storageLayer: string;
  layerLabel: string;
  tableName: string;
  fields: string[];
  recordCount: number;
  erasureStrategy: 'ANONYMIZE' | 'DELETE';
  samplePreview: Record<string, unknown>;
}

export interface DataLineageMapping {
  id: string;
  dataField: string;
  storageLayer: string;
  layerLabel: string;
  tableName: string;
  columnName: string;
  classification: string;
  erasureStrategy: string;
  retentionDays: number;
}

export interface DiscoveryResult {
  userId: string;
  isAnonymized: boolean;
  locations: DiscoveredStorageItem[];
  totalRecords: number;
  lineageMappings: DataLineageMapping[];
}

export interface ErasureCertificate {
  id: string;
  certificateId: string;
  userId: string;
  erasureRequestId: string;
  requestId: string;
  requestTimestamp: string;
  completionTimestamp: string;
  storageLocationsProcessedJson: string;
  status: string;
  verificationResultsJson: string;
  certificateIntegrityHash: string;
  notice: string;
}

export interface ErasureRequest {
  id: string;
  requestId: string;
  userId: string;
  status: string;
  requestType: string;
  reason: string;
  discoveredLocationsJson: string;
  summaryJson: string;
  certificateId: string | null;
  requestedAt: string;
  completedAt: string | null;
  certificate?: ErasureCertificate | null;
}

export interface RetentionPolicy {
  id: string;
  policyKey: string;
  dataCategory: string;
  storageLayer: string;
  tableName: string;
  retentionDays: number;
  advanceNoticeDays: number;
  action: 'DELETE' | 'ANONYMIZE';
  enabled: boolean;
  lastRunAt: string | null;
  updatedAt: string;
}

export interface RetentionNotification {
  id: string;
  userId: string | null;
  policyId: string;
  dataCategory: string;
  recordCount: number;
  scheduledExpiryAt: string;
  status: 'PENDING' | 'EXECUTED';
  isSimulated: boolean;
  message: string;
  createdAt: string;
}

export interface SecurityEvent {
  id: string;
  eventId: string;
  eventType: string;
  actorId: string;
  endpoint: string;
  targetTable: string;
  requestedFieldsJson: string;
  recordCount: number;
  affectedUserIdsJson: string;
  outcome: 'ALLOWED' | 'BLOCKED';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  detectionRule: string;
  details: string;
  createdAt: string;
}

export interface BreachIncident {
  id: string;
  incidentId: string;
  securityEventId: string;
  severity: 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suspiciousActivityType: string;
  affectedUserIdsJson: string;
  exposedFieldsJson: string;
  affectedUserCount: number;
  detectionReason: string;
  mitigationStatus: 'CONTAINED' | 'INVESTIGATING' | 'RESOLVED';
  actionTaken: string;
  notes: string;
  detectedAt: string;
  resolvedAt: string | null;
  securityEvent?: SecurityEvent;
}

export interface AuditLog {
  id: string;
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
  currentHash: string;
}

export interface ChainVerificationResult {
  valid: boolean;
  checkedRecords: number;
  brokenAtSequence: number | null;
  brokenEventId: string | null;
  reason: string | null;
  verifiedAt: string;
  disclaimer: string;
}

export interface AdminOverviewData {
  metrics: {
    totalUsers: number;
    activeUsers: number;
    anonymizedUsers: number;
    totalConsents: number;
    grantedConsents: number;
    deniedConsents: number;
    openErasureRequests: number;
    completedCertificates: number;
    openIncidents: number;
    totalIncidents: number;
    auditLogsCount: number;
    blockedMarketingCount: number;
    sentMarketingCount: number;
  };
  storageLayers: {
    layer1Records: number;
    layer2Activity: number;
    layer2Logins: number;
    layer2Analytics: number;
  };
  systemHealth: {
    database: string;
    consentChainValid: boolean;
    auditChainValid: boolean;
    retentionScheduler: string;
  };
  charts: {
    consentByPurpose: Array<{ purpose: string; granted: number; denied: number; withdrawn: number }>;
    consentStatus: Array<{ name: string; value: number }>;
    securityOutcomeBreakdown: Array<{ name: string; count: number }>;
    enforcementBreakdown: Array<{ name: string; count: number }>;
  };
  recentIncidents: BreachIncident[];
  recentErasureRequests: ErasureRequest[];
  recentAuditLogs: AuditLog[];
  users: Array<{
    id: string;
    name: string;
    email: string;
    isAnonymized: boolean;
    updatedAt: string;
    _count: { consentRecords: number; erasureRequests: number };
  }>;
}

export interface PortalSummaryData {
  user: {
    id: string;
    email: string;
    name: string;
    phone: string | null;
    location: string | null;
    role: string;
    isAnonymized: boolean;
    anonymizedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  profile: {
    fullName: string;
    email: string;
    phone: string | null;
    city: string | null;
    country: string | null;
    marketingEmail: string | null;
    isAnonymized: boolean;
    updatedAt: string;
  } | null;
  consents: ConsentRecord[];
  consentHistory: ConsentHistoryEvent[];
  discovery: DiscoveryResult;
  erasureRequests: ErasureRequest[];
  certificates: ErasureCertificate[];
  marketingLogs: MarketingDispatchLog[];
  retentionNotices: RetentionNotification[];
  auditLogs: AuditLog[];
}
