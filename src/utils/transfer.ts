import type { WhiteboardElement } from '../types/workspace';
import { MAX_PEER_FILE_BYTES, sanitizePeerId } from './validation';

export { MAX_PEER_FILE_BYTES };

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

/**
 * Generates a clean 4-digit numerical Peer ID (1000 - 9999).
 */
export function generateFourDigitPeerId(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function createPeerIdFromName(_name?: string, suffix?: string): string {
  if (suffix && /^\d{4}$/.test(suffix.trim())) {
    return suffix.trim();
  }
  return generateFourDigitPeerId();
}

export function extractJoinPeerIdFromUrl(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('join');
    if (!raw) return null;
    const cleaned = sanitizePeerId(raw);
    return cleaned.length >= 3 ? cleaned : null;
  } catch {
    return null;
  }
}

export function buildInviteLink(origin: string, pathname: string, peerId: string): string {
  const cleaned = sanitizePeerId(peerId);
  return `${origin}${pathname}?join=${encodeURIComponent(cleaned)}`;
}

export function computeLatencyLabel(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  return `${Math.round(ms)} ms`;
}

export type PeerWirePacketType =
  | 'text'
  | 'file'
  | 'ping'
  | 'pong'
  | 'profile'
  | 'wb-add'
  | 'wb-remove'
  | 'wb-clear'
  | 'meeting-signal'
  | 'caption'
  | 'room-roster';

export type MeetingSignalKind =
  | 'hand-raise'
  | 'hand-lower'
  | 'reaction'
  | 'screen-start'
  | 'screen-stop'
  | 'audio-mute'
  | 'audio-unmute'
  | 'video-off'
  | 'video-on';

export interface PeerWirePacket {
  type: PeerWirePacketType;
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
  boardId?: string;
  element?: WhiteboardElement;
  elementId?: string;
  signal?: MeetingSignalKind;
  reactionEmoji?: string;
  captionFinal?: boolean;
  rosterPeers?: Array<{ peerId: string; name: string; role?: string }>;
}

const VALID_PACKET_TYPES: ReadonlySet<string> = new Set([
  'text',
  'file',
  'ping',
  'pong',
  'profile',
  'wb-add',
  'wb-remove',
  'wb-clear',
  'meeting-signal',
  'caption',
  'room-roster',
]);

export function isPeerWirePacket(value: unknown): value is PeerWirePacket {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PeerWirePacket>;
  if (
    typeof candidate.type !== 'string' ||
    !VALID_PACKET_TYPES.has(candidate.type) ||
    typeof candidate.id !== 'string' ||
    candidate.id.length > 128 ||
    typeof candidate.senderPeerId !== 'string' ||
    typeof candidate.sentAtMs !== 'number' ||
    !Number.isFinite(candidate.sentAtMs)
  ) {
    return false;
  }
  if (candidate.type === 'file') {
    if (
      typeof candidate.fileSize === 'number' &&
      (!Number.isFinite(candidate.fileSize) ||
        candidate.fileSize < 0 ||
        candidate.fileSize > MAX_PEER_FILE_BYTES)
    ) {
      return false;
    }
  }
  if (candidate.type === 'room-roster' && !Array.isArray(candidate.rosterPeers)) {
    return false;
  }
  return true;
}
