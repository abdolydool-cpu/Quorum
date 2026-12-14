import { sanitizePeerId } from './validation';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** idx;
  return `${idx === 0 ? value : value.toFixed(1)} ${units[idx]}`;
}

export function isImageMimeType(mimeType: string): boolean {
  return mimeType.toLowerCase().startsWith('image/');
}

export function createPeerIdFromName(name: string, suffix?: string): string {
  const base = sanitizePeerId(name.toLowerCase()) || 'member';
  const cleanSuffix = sanitizePeerId(suffix || '') || Math.random().toString(36).slice(2, 6);
  return sanitizePeerId(`quorum-${base.slice(0, 24)}-${cleanSuffix.slice(0, 8)}`);
}

export function computeLatencyLabel(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  return `${Math.round(ms)} ms`;
}

export interface PeerWirePacket {
  type: 'text' | 'file' | 'ping' | 'pong' | 'profile';
  id: string;
  senderPeerId: string;
  senderName: string;
  sentAtMs: number;
  text?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  fileData?: ArrayBuffer | Uint8Array;
  role?: string;
}

export function isPeerWirePacket(value: unknown): value is PeerWirePacket {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PeerWirePacket>;
  return (
    typeof candidate.type === 'string' &&
    ['text', 'file', 'ping', 'pong', 'profile'].includes(candidate.type) &&
    typeof candidate.id === 'string' &&
    typeof candidate.senderPeerId === 'string' &&
    typeof candidate.sentAtMs === 'number'
  );
}
