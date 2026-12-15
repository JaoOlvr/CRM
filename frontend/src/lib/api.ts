import {
  AnalyticsOverviewResponse,
  AutomationSettings,
  AutomationStateResponse,
  Contact,
  Deal,
  InstanceQrResponse,
  InstanceStatusResponse,
  Message,
  PipelineStage,
  QuickReply,
  Sector,
  Tenant,
  Ticket,
  TicketCounts,
  TicketStatus,
  User,
  UserRole,
} from '../types';

export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'crm_auth_token';

export function resolveMediaUrl(url: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data?.error || `Erro na requisição (${response.status})`);
  }

  return data as T;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<{ token: string; user: User; tenant: Tenant }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    companyName: string;
    evolutionInstanceName?: string;
    name: string;
    email: string;
    password: string;
  }) =>
    request<{ token: string; user: User; tenant: Tenant }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: User; tenant: Tenant }>('/api/auth/me'),

  // Tickets
  listTickets: (params?: { status?: TicketStatus; sectorId?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.sectorId) query.set('sectorId', params.sectorId);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return request<{ tickets: Ticket[]; counts: TicketCounts }>(`/api/tickets${qs ? `?${qs}` : ''}`);
  },

  getTicketDetail: (ticketId: string) =>
    request<{
      ticket: Ticket;
      contactTickets: Array<{
        id: string;
        status: TicketStatus;
        createdAt: string;
        lastMessageAt: string;
        sector: { id: string; name: string; color: string } | null;
        user: { id: string; name: string } | null;
      }>;
      contactDeals: Array<{
        id: string;
        title: string;
        value: number;
        stage: { id: string; name: string; color: string; isWon: boolean; isLost: boolean };
        user: { id: string; name: string } | null;
      }>;
    }>(`/api/tickets/${ticketId}`),

  listMessages: (ticketId: string) =>
    request<{ messages: Message[] }>(`/api/tickets/${ticketId}/messages`),

  sendMessage: (ticketId: string, content: string) =>
    request<{ message: Message; ticket: Ticket; deliveredViaApi: boolean; warning?: string }>(
      `/api/tickets/${ticketId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      }
    ),

  sendMedia: async (ticketId: string, file: File, caption?: string) => {
    const token = getStoredToken();
    const formData = new FormData();
    formData.append('file', file);
    if (caption && caption.trim()) {
      formData.append('caption', caption.trim());
    }

    const response = await fetch(`${API_BASE}/api/tickets/${ticketId}/media`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || `Erro ao enviar mídia (${response.status})`);
    }
    return data as { message: Message; ticket: Ticket; deliveredViaApi: boolean; warning?: string };
  },

  autoAssignTicket: (ticketId: string) =>
    request<{ ticket: Ticket }>(`/api/tickets/${ticketId}/auto-assign`, { method: 'POST' }),

  acceptTicket: (ticketId: string) =>
    request<{ ticket: Ticket }>(`/api/tickets/${ticketId}/accept`, { method: 'PATCH' }),

  transferTicket: (
    ticketId: string,
    payload: { sectorId?: string | null; userId?: string | null; moveToQueue?: boolean }
  ) =>
    request<{ ticket: Ticket }>(`/api/tickets/${ticketId}/transfer`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  closeTicket: (ticketId: string) =>
    request<{ ticket: Ticket }>(`/api/tickets/${ticketId}/close`, { method: 'PATCH' }),

  reopenTicket: (ticketId: string) =>
    request<{ ticket: Ticket }>(`/api/tickets/${ticketId}/reopen`, { method: 'PATCH' }),

  markTicketRead: (ticketId: string) =>
    request<{ ticket: Ticket }>(`/api/tickets/${ticketId}/read`, { method: 'PATCH' }),

  // Contacts
  listContacts: (search?: string) => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return request<{ contacts: Contact[] }>(`/api/contacts${qs}`);
  },

  createContact: (payload: { name: string; phone: string; notes?: string; tags?: string[] }) =>
    request<{ contact: Contact }>('/api/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateContact: (
    contactId: string,
    payload: { name?: string; phone?: string; notes?: string | null; tags?: string[] }
  ) =>
    request<{ contact: Contact }>(`/api/contacts/${contactId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  startTicketForContact: (contactId: string) =>
    request<{ ticket: Ticket; created: boolean }>(`/api/contacts/${contactId}/tickets`, {
      method: 'POST',
    }),

  // Sectors
  listSectors: () => request<{ sectors: Sector[] }>('/api/sectors'),

  createSector: (payload: { name: string; color: string }) =>
    request<{ sector: Sector }>('/api/sectors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteSector: (sectorId: string) =>
    request<void>(`/api/sectors/${sectorId}`, { method: 'DELETE' }),

  // Users
  listUsers: () => request<{ users: User[] }>('/api/users'),

  createUser: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    sectorId?: string | null;
  }) =>
    request<{ user: User }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteUser: (userId: string) => request<void>(`/api/users/${userId}`, { method: 'DELETE' }),

  // Quick Replies
  listQuickReplies: () => request<{ quickReplies: QuickReply[] }>('/api/quick-replies'),

  createQuickReply: (payload: { shortcut: string; title: string; content: string }) =>
    request<{ quickReply: QuickReply }>('/api/quick-replies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteQuickReply: (id: string) =>
    request<void>(`/api/quick-replies/${id}`, { method: 'DELETE' }),

  // Instance (Evolution API v2)
  getInstanceStatus: () => request<InstanceStatusResponse>('/api/instance/status'),

  getInstanceQrCode: () => request<InstanceQrResponse>('/api/instance/qrcode'),

  updateInstanceSettings: (payload: {
    evolutionInstanceName?: string;
    evolutionApiKey?: string;
  }) =>
    request<{ tenant: Tenant }>('/api/instance/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  simulateInboundMessage: (payload: { phone: string; name: string; content: string }) =>
    request<{ ok: boolean }>('/api/instance/simulate-inbound', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Automation (URA & Round-Robin)
  getAutomationSettings: () => request<AutomationStateResponse>('/api/automation/settings'),

  updateAutomationSettings: (payload: Partial<AutomationSettings>) =>
    request<{ settings: AutomationSettings; menuPreview: string }>('/api/automation/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Analytics & SLA
  getAnalyticsOverview: (days = 7) =>
    request<AnalyticsOverviewResponse>(`/api/analytics/overview?days=${days}`),

  // Pipeline Kanban (CRM)
  getPipeline: () => request<{ stages: PipelineStage[] }>('/api/pipeline'),

  createPipelineStage: (payload: {
    name: string;
    color: string;
    isWon?: boolean;
    isLost?: boolean;
  }) =>
    request<{ stage: PipelineStage }>('/api/pipeline/stages', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deletePipelineStage: (stageId: string) =>
    request<void>(`/api/pipeline/stages/${stageId}`, { method: 'DELETE' }),

  createDeal: (payload: {
    contactId: string;
    stageId: string;
    userId?: string | null;
    title: string;
    value: number;
    notes?: string | null;
  }) =>
    request<{ deal: Deal }>('/api/pipeline/deals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateDeal: (
    dealId: string,
    payload: {
      stageId?: string;
      userId?: string | null;
      title?: string;
      value?: number;
      notes?: string | null;
    }
  ) =>
    request<{ deal: Deal }>(`/api/pipeline/deals/${dealId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteDeal: (dealId: string) =>
    request<void>(`/api/pipeline/deals/${dealId}`, { method: 'DELETE' }),
};
