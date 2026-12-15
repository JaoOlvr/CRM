import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { MediaType } from '@prisma/client';
import { AppError } from './error.middleware';

export const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
export const UPLOADS_DIR = IS_SERVERLESS ? '/tmp/uploads' : path.resolve(process.cwd(), 'uploads');

function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

if (!IS_SERVERLESS) {
  ensureUploadsDir();
}

const ALLOWED_MIME_PREFIXES = ['image/', 'audio/'];
const ALLOWED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
  'application/zip',
  'video/mp4',
  'application/octet-stream',
]);

export function resolveMediaTypeFromMime(mimeType: string): MediaType {
  if (mimeType.startsWith('image/')) return MediaType.IMAGE;
  if (mimeType.startsWith('audio/')) return MediaType.AUDIO;
  return MediaType.DOCUMENT;
}

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadsDir();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 12);
    const safeBase = path
      .basename(file.originalname || 'arquivo', ext)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .slice(0, 40);
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    cb(null, `${unique}-${safeBase || 'media'}${ext}`);
  },
});

export const mediaUpload = multer({
  storage: IS_SERVERLESS ? multer.memoryStorage() : diskStorage,
  limits: {
    fileSize: IS_SERVERLESS ? 4 * 1024 * 1024 : 20 * 1024 * 1024, // 4MB na Vercel Serverless, 20MB local/VPS
  },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.toLowerCase();
    const allowed =
      ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) ||
      ALLOWED_DOCUMENT_MIMES.has(mime);

    if (!allowed) {
      cb(new AppError(`Tipo de arquivo não suportado (${file.mimetype}).`, 400));
      return;
    }
    cb(null, true);
  },
});
