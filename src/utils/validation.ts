import type {
  UserStatus,
  WhiteboardElement,
  WhiteboardElementKind,
  WhiteboardPoint,
} from '../types/workspace';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const FOUR_DIGIT_CODE_PATTERN = /^\d{4}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{3,8}$/;
export const MAX_PEER_FILE_BYTES = 25 * 1024 * 1024;

export const FIELD_LIMITS = {
  uidMax: 128,
  emailMax: 254,
  displayNameMax: 80,
  photoUrlMax: 500,
  roleMax: 60,
  departmentMax: 60,
  bioMax: 280,
  peerIdMin: 3,
  peerIdMax: 80,
  contactNameMax: 80,
  notesMax: 240,
  classTitleMin: 2,
  classTitleMax: 120,
  subjectMax: 60,
  instructorMax: 80,
  startTimeIsoMax: 40,
  descriptionMax: 400,
  durationMin: 5,
  durationMax: 480,
  reminderMin: 0,
  reminderMax: 1440,
  messageTextMax: 2000,
  fileNameMax: 160,
  mimeTypeMax: 100,
  maxFileSizeBytes: 104857600,
  whiteboardTitleMax: 100,
  whiteboardTextMax: 500,
  whiteboardMaxPoints: 350,
} as const;

export const VALID_STATUSES: ReadonlyArray<UserStatus> = [
  'available',
  'in-class',
  'busy',
  'away',
];

const VALID_WB_KINDS: ReadonlySet<WhiteboardElementKind> = new Set([
  'pen',
  'highlighter',
  'line',
  'rect',
  'circle',
  'text',
]);

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase().slice(0, FIELD_LIMITS.emailMax);
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= 3 &&
    normalized.length <= FIELD_LIMITS.emailMax &&
    EMAIL_PATTERN.test(normalized)
  );
}

export function sanitizePeerId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, FIELD_LIMITS.peerIdMax);
}

export function isValidPeerId(value: string): boolean {
  return (
    value.length >= FIELD_LIMITS.peerIdMin &&
    value.length <= FIELD_LIMITS.peerIdMax &&
    ID_PATTERN.test(value)
  );
}

export function isFourDigitCode(value: string): boolean {
  return FOUR_DIGIT_CODE_PATTERN.test(value.trim());
}

export function sanitizeFileName(raw: string): string {
  const base = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .split(/[\\/]/)
    .pop() || '';
  const cleaned = base.replace(/^\.+/, '').trim().slice(0, FIELD_LIMITS.fileNameMax);
  return cleaned || 'shared-file';
}

export function isValidPhotoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > FIELD_LIMITS.photoUrlMax) return false;
  if (trimmed.startsWith('./avatars/') || trimmed.startsWith('/avatars/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function downsamplePoints(
  points: WhiteboardPoint[],
  maxCount: number = FIELD_LIMITS.whiteboardMaxPoints
): WhiteboardPoint[] {
  const finite = points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (finite.length <= maxCount) {
    return finite.map((p) => ({
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
    }));
  }
  const result: WhiteboardPoint[] = [];
  const step = (finite.length - 1) / (maxCount - 1);
  for (let i = 0; i < maxCount; i += 1) {
    const idx = Math.min(finite.length - 1, Math.round(i * step));
    const pt = finite[idx];
    result.push({
      x: Math.round(pt.x * 100) / 100,
      y: Math.round(pt.y * 100) / 100,
    });
  }
  return result;
}

export function sanitizePeerWhiteboardElement(
  raw: unknown,
  ownerId: string,
  boardId: string
): WhiteboardElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const el = raw as Partial<WhiteboardElement>;
  if (typeof el.kind !== 'string' || !VALID_WB_KINDS.has(el.kind as WhiteboardElementKind)) {
    return null;
  }
  const cleanId = typeof el.id === 'string' ? sanitizePeerId(el.id) : '';
  const id = cleanId || `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const rawColor = typeof el.color === 'string' ? el.color.trim() : '';
  const color = HEX_COLOR_PATTERN.test(rawColor) ? rawColor : '#131619';
  const rawStroke = Number(el.strokeWidth);
  const strokeWidth = Number.isFinite(rawStroke) ? Math.min(32, Math.max(1, rawStroke)) : 3;
  const rawPoints = Array.isArray(el.points) ? el.points : [];
  const points = downsamplePoints(rawPoints as WhiteboardPoint[], FIELD_LIMITS.whiteboardMaxPoints);
  const clampCoord = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(20000, Math.max(-20000, n)) : 0;
  };
  const text =
    typeof el.text === 'string' ? clampString(el.text, FIELD_LIMITS.whiteboardTextMax) : '';

  return {
    id,
    ownerId,
    boardId,
    kind: el.kind as WhiteboardElementKind,
    color,
    strokeWidth,
    points,
    x1: clampCoord(el.x1),
    y1: clampCoord(el.y1),
    x2: clampCoord(el.x2),
    y2: clampCoord(el.y2),
    text,
    createdAtMs:
      typeof el.createdAtMs === 'number' && Number.isFinite(el.createdAtMs)
        ? el.createdAtMs
        : Date.now(),
  };
}

export interface ProfileFormInput {
  displayName: string;
  role: string;
  department: string;
  bio: string;
  peerId: string;
  status: UserStatus;
}

export interface ValidationResult<T> {
  ok: boolean;
  error?: string;
  sanitized?: T;
}

export function validateProfileForm(input: ProfileFormInput): ValidationResult<ProfileFormInput> {
  const displayName = clampString(input.displayName, FIELD_LIMITS.displayNameMax);
  if (displayName.length < 1) {
    return { ok: false, error: 'Display name is required.' };
  }

  const role = clampString(input.role, FIELD_LIMITS.roleMax);
  if (role.length < 1) {
    return { ok: false, error: 'Role or title is required.' };
  }

  const peerId = sanitizePeerId(input.peerId);
  if (!isValidPeerId(peerId)) {
    return {
      ok: false,
      error: 'Peer ID must be 3–80 characters using only letters, numbers, hyphens, or underscores.',
    };
  }

  const status = VALID_STATUSES.includes(input.status) ? input.status : 'available';

  return {
    ok: true,
    sanitized: {
      displayName,
      role,
      department: clampString(input.department, FIELD_LIMITS.departmentMax),
      bio: clampString(input.bio, FIELD_LIMITS.bioMax),
      peerId,
      status,
    },
  };
}

export interface ContactFormInput {
  peerId: string;
  name: string;
  email: string;
  role: string;
  notes: string;
}

export function validateContactForm(input: ContactFormInput): ValidationResult<ContactFormInput> {
  const peerId = sanitizePeerId(input.peerId);
  if (!isValidPeerId(peerId)) {
    return {
      ok: false,
      error: 'Peer ID must be 3–80 characters (letters, numbers, hyphens, underscores).',
    };
  }

  const name = clampString(input.name, FIELD_LIMITS.contactNameMax);
  if (name.length < 1) {
    return { ok: false, error: 'Display name is required.' };
  }

  const email = normalizeEmail(input.email || '');
  if (email.length > 0 && !isValidEmailFormat(email)) {
    return { ok: false, error: 'Enter a valid email address or leave email blank.' };
  }

  return {
    ok: true,
    sanitized: {
      peerId,
      name,
      email,
      role: clampString(input.role, FIELD_LIMITS.roleMax) || 'Participant',
      notes: clampString(input.notes, FIELD_LIMITS.notesMax),
    },
  };
}

export interface ClassFormInput {
  title: string;
  subject: string;
  instructor: string;
  startTimeIso: string;
  durationMinutes: number;
  reminderMinutes: number;
  peerRoomId: string;
  description: string;
}

export function validateClassForm(input: ClassFormInput): ValidationResult<ClassFormInput> {
  const title = clampString(input.title, FIELD_LIMITS.classTitleMax);
  if (title.length < FIELD_LIMITS.classTitleMin) {
    return { ok: false, error: 'Class title must be at least 2 characters.' };
  }

  const subject = clampString(input.subject, FIELD_LIMITS.subjectMax);
  if (subject.length < 1) {
    return { ok: false, error: 'Subject or course code is required.' };
  }

  const instructor = clampString(input.instructor, FIELD_LIMITS.instructorMax);
  if (instructor.length < 1) {
    return { ok: false, error: 'Instructor name is required.' };
  }

  const startMs = Date.parse(input.startTimeIso);
  if (!Number.isFinite(startMs)) {
    return { ok: false, error: 'Please select a valid start date and time.' };
  }

  const durationMinutes = Math.round(Number(input.durationMinutes));
  if (
    !Number.isFinite(durationMinutes) ||
    durationMinutes < FIELD_LIMITS.durationMin ||
    durationMinutes > FIELD_LIMITS.durationMax
  ) {
    return {
      ok: false,
      error: `Duration must be between ${FIELD_LIMITS.durationMin} and ${FIELD_LIMITS.durationMax} minutes.`,
    };
  }

  const reminderMinutes = Math.round(Number(input.reminderMinutes));
  if (
    !Number.isFinite(reminderMinutes) ||
    reminderMinutes < FIELD_LIMITS.reminderMin ||
    reminderMinutes > FIELD_LIMITS.reminderMax
  ) {
    return {
      ok: false,
      error: `Reminder lead time must be between ${FIELD_LIMITS.reminderMin} and ${FIELD_LIMITS.reminderMax} minutes.`,
    };
  }

  const peerRoomId = sanitizePeerId(input.peerRoomId);
  if (!isValidPeerId(peerRoomId)) {
    return {
      ok: false,
      error: 'Host Peer ID must be 3–80 valid characters (letters, numbers, hyphens, underscores).',
    };
  }

  return {
    ok: true,
    sanitized: {
      title,
      subject,
      instructor,
      startTimeIso: new Date(startMs).toISOString().slice(0, FIELD_LIMITS.startTimeIsoMax),
      durationMinutes,
      reminderMinutes,
      peerRoomId,
      description: clampString(input.description, FIELD_LIMITS.descriptionMax),
    },
  };
}

export function validateWhiteboardTitle(raw: string): ValidationResult<string> {
  const title = clampString(raw, FIELD_LIMITS.whiteboardTitleMax);
  if (title.length < 1) {
    return { ok: false, error: 'Board title is required.' };
  }
  return { ok: true, sanitized: title };
}
