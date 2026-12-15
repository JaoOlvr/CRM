import { env } from '../config/env';

interface EvolutionConfig {
  instanceName: string;
  apiKey?: string | null;
}

interface SendTextParams {
  config: EvolutionConfig;
  phone: string;
  text: string;
}

interface SendMediaParams {
  config: EvolutionConfig;
  phone: string;
  mediaType: 'IMAGE' | 'AUDIO' | 'DOCUMENT';
  mediaBase64: string;
  mimeType: string;
  fileName: string;
  caption?: string;
}

export interface SendTextResult {
  externalId: string | null;
  remoteJid: string;
  deliveredViaApi: boolean;
  warning?: string;
}

export interface InstanceStatusResult {
  instanceName: string;
  state: 'open' | 'connecting' | 'close' | 'unreachable';
  connected: boolean;
  details?: unknown;
}

export interface InstanceQrResult {
  instanceName: string;
  qrcodeBase64: string | null;
  pairingCode: string | null;
  state: string;
  message?: string;
}

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

function getHeaders(apiKey?: string | null): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    apikey: apiKey || env.evolutionApiKey,
  };
}

export const evolutionService = {
  async sendText({ config, phone, text }: SendTextParams): Promise<SendTextResult> {
    const cleanPhone = normalizePhone(phone);
    const remoteJid = `${cleanPhone}@s.whatsapp.net`;
    const url = `${env.evolutionApiUrl}/message/sendText/${encodeURIComponent(config.instanceName)}`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: getHeaders(config.apiKey),
        body: JSON.stringify({
          number: cleanPhone,
          text,
          delay: 300,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const data = (await response.json().catch(() => ({}))) as Record<string, any>;

      if (!response.ok) {
        const apiErr = data?.message || data?.error || `HTTP ${response.status}`;
        if (env.evolutionMockOnError) {
          console.warn(`[Evolution API] Erro (${apiErr}) — operando em modo fallback local.`);
          return {
            externalId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            remoteJid,
            deliveredViaApi: false,
            warning: `Evolution API indisponível (${apiErr}). Mensagem salva localmente.`,
          };
        }
        throw new Error(`Falha ao enviar via Evolution API: ${apiErr}`);
      }

      const externalId = data?.key?.id ?? data?.id ?? null;
      const responseJid = data?.key?.remoteJid ?? remoteJid;

      return {
        externalId,
        remoteJid: responseJid,
        deliveredViaApi: true,
      };
    } catch (error) {
      if (env.evolutionMockOnError) {
        const msg = error instanceof Error ? error.message : 'Erro de conexão';
        console.warn(`[Evolution API] Sem conexão (${msg}) — salvando mensagem localmente.`);
        return {
          externalId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          remoteJid,
          deliveredViaApi: false,
          warning: `Evolution API não conectada (${msg}). Mensagem registrada em modo simulação.`,
        };
      }
      throw error;
    }
  },

  async sendMedia({
    config,
    phone,
    mediaType,
    mediaBase64,
    mimeType,
    fileName,
    caption,
  }: SendMediaParams): Promise<SendTextResult> {
    const cleanPhone = normalizePhone(phone);
    const remoteJid = `${cleanPhone}@s.whatsapp.net`;

    const isAudio = mediaType === 'AUDIO';
    const endpoint = isAudio
      ? `${env.evolutionApiUrl}/message/sendWhatsAppAudio/${encodeURIComponent(config.instanceName)}`
      : `${env.evolutionApiUrl}/message/sendMedia/${encodeURIComponent(config.instanceName)}`;

    const body = isAudio
      ? {
          number: cleanPhone,
          audio: mediaBase64,
          encoding: true,
        }
      : {
          number: cleanPhone,
          mediatype: mediaType === 'IMAGE' ? 'image' : 'document',
          mimetype: mimeType,
          caption: caption || '',
          media: mediaBase64,
          fileName,
        };

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: getHeaders(config.apiKey),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });

      const data = (await response.json().catch(() => ({}))) as Record<string, any>;

      if (!response.ok) {
        const apiErr = data?.message || data?.error || `HTTP ${response.status}`;
        if (env.evolutionMockOnError) {
          console.warn(`[Evolution API] Erro ao enviar mídia (${apiErr}) — fallback local.`);
          return {
            externalId: `local-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            remoteJid,
            deliveredViaApi: false,
            warning: `Evolution API indisponível (${apiErr}). Mídia salva localmente.`,
          };
        }
        throw new Error(`Falha ao enviar mídia via Evolution API: ${apiErr}`);
      }

      return {
        externalId: data?.key?.id ?? data?.id ?? null,
        remoteJid: data?.key?.remoteJid ?? remoteJid,
        deliveredViaApi: true,
      };
    } catch (error) {
      if (env.evolutionMockOnError) {
        const msg = error instanceof Error ? error.message : 'Erro de conexão';
        console.warn(`[Evolution API] Sem conexão para mídia (${msg}) — salvando localmente.`);
        return {
          externalId: `local-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          remoteJid,
          deliveredViaApi: false,
          warning: `Evolution API não conectada (${msg}). Mídia registrada em modo simulação.`,
        };
      }
      throw error;
    }
  },

  async getConnectionState(config: EvolutionConfig): Promise<InstanceStatusResult> {
    const url = `${env.evolutionApiUrl}/instance/connectionState/${encodeURIComponent(config.instanceName)}`;

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: getHeaders(config.apiKey),
        signal: AbortSignal.timeout(6000),
      });

      if (!response.ok) {
        return {
          instanceName: config.instanceName,
          state: 'close',
          connected: false,
          details: { status: response.status },
        };
      }

      const data = (await response.json().catch(() => ({}))) as Record<string, any>;
      const rawState = String(data?.instance?.state ?? data?.state ?? 'close').toLowerCase();
      const state: InstanceStatusResult['state'] =
        rawState === 'open' ? 'open' : rawState === 'connecting' ? 'connecting' : 'close';

      return {
        instanceName: config.instanceName,
        state,
        connected: state === 'open',
        details: data,
      };
    } catch {
      return {
        instanceName: config.instanceName,
        state: 'unreachable',
        connected: false,
        details: { error: 'Não foi possível conectar ao servidor Evolution API configurado.' },
      };
    }
  },

  async getQrCode(config: EvolutionConfig): Promise<InstanceQrResult> {
    const url = `${env.evolutionApiUrl}/instance/connect/${encodeURIComponent(config.instanceName)}`;

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: getHeaders(config.apiKey),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        return {
          instanceName: config.instanceName,
          qrcodeBase64: null,
          pairingCode: null,
          state: 'close',
          message: `Instância não encontrada ou indisponível (HTTP ${response.status}). Verifique o nome da instância na Evolution API.`,
        };
      }

      const data = (await response.json().catch(() => ({}))) as Record<string, any>;
      const base64 = data?.base64 ?? data?.qrcode?.base64 ?? null;
      const pairingCode = data?.pairingCode ?? null;

      return {
        instanceName: config.instanceName,
        qrcodeBase64: base64,
        pairingCode,
        state: base64 ? 'connecting' : 'open',
        message: base64
          ? 'Escaneie o QR Code no WhatsApp para conectar.'
          : 'Instância já conectada ou aguardando geração de QR Code.',
      };
    } catch {
      return {
        instanceName: config.instanceName,
        qrcodeBase64: null,
        pairingCode: null,
        state: 'unreachable',
        message: `Não foi possível alcançar a Evolution API em ${env.evolutionApiUrl}.`,
      };
    }
  },
};
