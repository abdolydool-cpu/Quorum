import type { UserStatus } from '../types/workspace';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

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
} as const;

export const VALID_STATUSES: ReadonlyArray<UserStatus> = [
  'available',
  'in-class',
  'busy',
  'away',
];

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function sanitizePeerId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, FIELD_LIMITS.peerIdMax);
  return cleaned;
}

export function isValidPeerId(value: string): boolean {
  return (
    value.length >= FIELD_LIMITS.peerIdMin &&
    value.length <= FIELD_LIMITS.peerIdMax &&
    ID_PATTERN.test(value)
  );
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

  const peerId = input.peerId.trim();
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
  role: string;
  notes: string;
}

export function validateContactForm(input: ContactFormInput): ValidationResult<ContactFormInput> {
  const peerId = input.peerId.trim();
  if (!isValidPeerId(peerId)) {
    return {
      ok: false,
      error: 'PeerJS ID must be 3–80 characters (letters, numbers, hyphens, underscores).',
    };
  }

  const name = clampString(input.name, FIELD_LIMITS.contactNameMax);
  if (name.length < 1) {
    return { ok: false, error: 'Contact name is required.' };
  }

  return {
    ok: true,
    sanitized: {
      peerId,
      name,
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

  const peerRoomId = input.peerRoomId.trim();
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
