export type UserRole = 'ADMIN' | 'AGENT';
export type TicketStatus = 'WAITING' | 'OPEN' | 'CLOSED';
export type MediaType = 'TEXT' | 'IMAGE' | 'AUDIO' | 'DOCUMENT';
export type MessageStatus = 'SENT' | 'DELIVERED' | 'READ';

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  evolutionInstanceName: string;
}

export interface Sector {
  id: string;
  tenantId: string;
  name: string;
  color: string;
  _count?: {
    users: number;
    tickets: number;
  };
}

export interface User {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  sectorId: string | null;
  sector?: Sector | null;
  isOnline: boolean;
}

export interface Contact {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  profilePicUrl: string | null;
  notes: string | null;
  tags: string[];
  createdAt?: string;
  updatedAt?: string;
  _count?: {
    tickets: number;
  };
}

export interface Message {
  id: string;
  ticketId: string;
  externalId?: string | null;
  remoteJid: string;
  fromMe: boolean;
  content: string;
  mediaUrl: string | null;
  mediaType: MediaType;
  status: MessageStatus;
  createdAt: string;
}

export interface Ticket {
  id: string;
  tenantId: string;
  contactId: string;
  userId: string | null;
  sectorId: string | null;
  status: TicketStatus;
  unreadCount: number;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  contact: Contact;
  sector: Sector | null;
  user: Pick<User, 'id' | 'name' | 'email' | 'role' | 'sectorId' | 'isOnline'> | null;
  messages?: Message[];
}

export interface TicketCounts {
  OPEN: number;
  WAITING: number;
  CLOSED: number;
}

export interface QuickReply {
  id: string;
  tenantId: string;
  shortcut: string;
  title: string;
  content: string;
}

export interface InstanceStatusResponse {
  instanceName: string;
  state: 'open' | 'connecting' | 'close' | 'unreachable';
  connected: boolean;
  evolutionApiUrl: string;
  webhookUrl: string;
  hasCustomApiKey: boolean;
  details?: unknown;
}

export interface InstanceQrResponse {
  instanceName: string;
  qrcodeBase64: string | null;
  pairingCode: string | null;
  state: string;
  message?: string;
}

export type ActiveNavTab =
  | 'chat'
  | 'dashboard'
  | 'pipeline'
  | 'contacts'
  | 'team'
  | 'automation'
  | 'instance';

export interface PipelineStage {
  id: string;
  tenantId: string;
  name: string;
  color: string;
  order: number;
  isWon: boolean;
  isLost: boolean;
  deals: Deal[];
}

export interface Deal {
  id: string;
  tenantId: string;
  contactId: string;
  stageId: string;
  userId: string | null;
  title: string;
  value: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  contact: Pick<Contact, 'id' | 'name' | 'phone' | 'profilePicUrl' | 'tags'>;
  stage: Omit<PipelineStage, 'deals'>;
  user: Pick<User, 'id' | 'name' | 'email' | 'isOnline'> | null;
}

export interface AnalyticsOverviewResponse {
  periodDays: number;
  slaTargetMinutes: number;
  summary: {
    periodTickets: number;
    currentQueue: TicketCounts;
    avgFirstResponseMinutes: number | null;
    avgResolutionMinutes: number | null;
    slaComplianceRate: number | null;
  };
  dailyVolume: Array<{
    date: string;
    label: string;
    opened: number;
    closed: number;
  }>;
  sectorBreakdown: Array<{
    sectorId: string;
    name: string;
    color: string;
    total: number;
    open: number;
    waiting: number;
    closed: number;
  }>;
  agentPerformance: Array<{
    userId: string;
    name: string;
    isOnline: boolean;
    openTickets: number;
    closedTickets: number;
    messagesSent: number;
    avgFirstResponseMinutes: number | null;
  }>;
  pipelineSummary: {
    totalDeals: number;
    openDealsCount: number;
    openPipelineValue: number;
    wonDealsCount: number;
    wonValue: number;
    lostDealsCount: number;
    conversionRate: number | null;
  };
}

export interface AutomationSettings {
  triageBotEnabled: boolean;
  triageGreeting: string;
  autoAssignEnabled: boolean;
}

export interface AutomationStateResponse {
  settings: AutomationSettings;
  menuPreview: string;
  sectors: Sector[];
  onlineAgents: Array<{
    id: string;
    name: string;
    sectorId: string | null;
    _count: { tickets: number };
  }>;
}
