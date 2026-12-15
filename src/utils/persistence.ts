import type {
  MeetingNote,
  UserProfile,
  WorkspaceView,
} from '../types/workspace';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RememberedAccount {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  peerId: string;
  lastSeenMs: number;
}

export interface WorkspacePrefs {
  activeView: WorkspaceView;
  selectedChatPeerId: string | null;
  activeBoardId: string | null;
  captionsEnabled: boolean;
  captionLanguage: string;
  autoNotesEnabled: boolean;
}

const ACCOUNTS_KEY = 'quorum:v1:accounts';
const LEGACY_PREFIXES = ['quorum:v1:user:'];

const DEFAULT_PREFS: WorkspacePrefs = {
  activeView: 'overview',
  selectedChatPeerId: null,
  activeBoardId: null,
  captionsEnabled: false,
  captionLanguage: 'en-US',
  autoNotesEnabled: true,
};

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage unavailable (private browsing / SSR)
  }
  return null;
}

function userProfileKey(uid: string): string {
  return `quorum:v1:user:${uid}:profile`;
}

function userPrefsKey(uid: string): string {
  return `quorum:v1:user:${uid}:prefs`;
}

function userNotesKey(uid: string): string {
  return `quorum:v1:user:${uid}:notes`;
}

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveCachedProfile(
  uid: string,
  profile: UserProfile,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage || !uid) return;
  try {
    storage.setItem(userProfileKey(uid), JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedProfile(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): UserProfile | null {
  if (!storage || !uid) return null;
  const parsed = safeParseJson<UserProfile>(storage.getItem(userProfileKey(uid)));
  if (!parsed || parsed.uid !== uid || !parsed.peerId || !parsed.displayName) {
    return null;
  }
  return parsed;
}

export function saveRememberedAccount(
  profile: UserProfile,
  storage: StorageLike | null = getDefaultStorage()
): RememberedAccount[] {
  const existing = loadRememberedAccounts(storage);
  if (!profile.uid) return existing;
  const entry: RememberedAccount = {
    uid: profile.uid,
    displayName: profile.displayName,
    email: profile.email,
    photoURL: profile.photoURL,
    peerId: profile.peerId,
    lastSeenMs: Date.now(),
  };
  const merged = [entry, ...existing.filter((item) => item.uid !== profile.uid)].slice(0, 12);
  if (storage) {
    try {
      storage.setItem(ACCOUNTS_KEY, JSON.stringify(merged));
    } catch {
      // Ignore quota errors
    }
  }
  return merged;
}

export function loadRememberedAccounts(
  storage: StorageLike | null = getDefaultStorage()
): RememberedAccount[] {
  if (!storage) return [];
  const parsed = safeParseJson<RememberedAccount[]>(storage.getItem(ACCOUNTS_KEY));
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item) =>
      item &&
      typeof item.uid === 'string' &&
      typeof item.displayName === 'string' &&
      typeof item.peerId === 'string'
  );
}

export function saveWorkspacePrefs(
  uid: string,
  patch: Partial<WorkspacePrefs>,
  storage: StorageLike | null = getDefaultStorage()
): WorkspacePrefs {
  const current = loadWorkspacePrefs(uid, storage);
  const next: WorkspacePrefs = {
    ...current,
    ...patch,
    activeView:
      patch.activeView === 'call'
        ? current.activeView === 'call'
          ? 'overview'
          : current.activeView
        : patch.activeView || current.activeView,
  };
  if (storage && uid) {
    try {
      storage.setItem(userPrefsKey(uid), JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function loadWorkspacePrefs(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): WorkspacePrefs {
  if (!storage || !uid) return { ...DEFAULT_PREFS };
  const parsed = safeParseJson<Partial<WorkspacePrefs>>(storage.getItem(userPrefsKey(uid)));
  if (!parsed) return { ...DEFAULT_PREFS };
  return {
    ...DEFAULT_PREFS,
    ...parsed,
    activeView: parsed.activeView === 'call' ? 'overview' : parsed.activeView || 'overview',
  };
}

export function saveLocalMeetingNote(
  uid: string,
  note: MeetingNote,
  storage: StorageLike | null = getDefaultStorage()
): MeetingNote[] {
  const current = loadLocalMeetingNotes(uid, storage);
  const next = [note, ...current.filter((item) => item.id !== note.id)]
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, 40);
  if (storage && uid) {
    try {
      storage.setItem(userNotesKey(uid), JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function mergeMeetingNotes(
  localNotes: MeetingNote[],
  remoteNotes: MeetingNote[]
): MeetingNote[] {
  const byId = new Map<string, MeetingNote>();
  for (const note of localNotes) {
    byId.set(note.id, note);
  }
  for (const remote of remoteNotes) {
    const existing = byId.get(remote.id);
    if (!existing || remote.updatedAtMs >= existing.updatedAtMs) {
      byId.set(remote.id, remote);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, 40);
}

export function loadLocalMeetingNotes(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): MeetingNote[] {
  if (!storage || !uid) return [];
  const parsed = safeParseJson<MeetingNote[]>(storage.getItem(userNotesKey(uid)));
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((n) => n && typeof n.id === 'string' && typeof n.title === 'string');
}

export { LEGACY_PREFIXES };
