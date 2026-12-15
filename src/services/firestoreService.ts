import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ChatMessage,
  ClassStatus,
  DirectoryEntry,
  MeetingNote,
  PeerContact,
  ScheduledClass,
  UserProfile,
  Whiteboard,
  WhiteboardElement,
} from '../types/workspace';
import { generateFourDigitPeerId } from '../utils/transfer';
import {
  clampString,
  downsamplePoints,
  FIELD_LIMITS,
  isValidEmailFormat,
  isValidPeerId,
  isValidPhotoUrl,
  normalizeEmail,
  sanitizePeerId,
} from '../utils/validation';

function toMillis(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return 0;
}

export async function hashEmail(email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  const bytes = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function syncEmailDirectoryEntry(profile: UserProfile): Promise<void> {
  const email = normalizeEmail(profile.email || '');
  const peerId = sanitizePeerId(profile.peerId || '');
  if (!isValidEmailFormat(email) || !isValidPeerId(peerId)) return;

  const emailHash = await hashEmail(email);
  const path = `emailDirectory/${emailHash}`;
  const ref = doc(db, 'emailDirectory', emailHash);
  const displayName = clampString(profile.displayName || 'User', FIELD_LIMITS.displayNameMax);
  const role = clampString(profile.role || 'Member', FIELD_LIMITS.roleMax);
  const photoURL = clampString(profile.photoURL || '', FIELD_LIMITS.photoUrlMax);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: profile.uid,
        emailHash,
        peerId,
        displayName,
        role,
        photoURL,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const current = snap.data() as DirectoryEntry;
    if (current.ownerId !== profile.uid) return;

    if (
      current.peerId === peerId &&
      current.displayName === displayName &&
      current.role === role &&
      current.photoURL === photoURL
    ) {
      return;
    }

    await updateDoc(ref, {
      peerId,
      displayName,
      role,
      photoURL,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function lookupUserByEmail(rawEmail: string): Promise<DirectoryEntry | null> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmailFormat(email)) return null;
  const emailHash = await hashEmail(email);
  const path = `emailDirectory/${emailHash}`;
  try {
    const snap = await getDoc(doc(db, 'emailDirectory', emailHash));
    if (!snap.exists()) return null;
    return snap.data() as DirectoryEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as UserProfile;
    void syncEmailDirectoryEntry(data);
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(
  user: User,
  input: {
    displayName: string;
    photoURL: string;
    role?: string;
    peerId?: string;
  }
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const resolvedEmail = normalizeEmail(
    user.email || user.providerData?.find((p) => p.email)?.email || ''
  );

  const displayName = clampString(
    input.displayName || user.displayName || resolvedEmail.split('@')[0] || 'Workspace Member',
    FIELD_LIMITS.displayNameMax
  );
  const safePhoto = isValidPhotoUrl(input.photoURL)
    ? clampString(input.photoURL, FIELD_LIMITS.photoUrlMax)
    : '';
  const peerId = sanitizePeerId(input.peerId || '') || generateFourDigitPeerId();
  const role = clampString(input.role || 'Member', FIELD_LIMITS.roleMax) || 'Member';

  const profilePayload = {
    uid: user.uid,
    email: clampString(resolvedEmail || 'member@example.com', FIELD_LIMITS.emailMax),
    displayName,
    photoURL: safePhoto,
    role,
    department: 'Workspace',
    bio: '',
    status: 'available' as const,
    peerId,
    notificationsEnabled: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, profilePayload);
    const createdProfile: UserProfile = {
      ...profilePayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    void syncEmailDirectoryEntry(createdProfile);
    return createdProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Pick<
    UserProfile,
    | 'displayName'
    | 'photoURL'
    | 'role'
    | 'department'
    | 'bio'
    | 'status'
    | 'peerId'
    | 'notificationsEnabled'
  >,
  email?: string
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const cleanPeerId = sanitizePeerId(patch.peerId);
  const cleanDisplayName = clampString(patch.displayName, FIELD_LIMITS.displayNameMax);
  const cleanRole = clampString(patch.role, FIELD_LIMITS.roleMax);
  const cleanPhotoURL = clampString(patch.photoURL, FIELD_LIMITS.photoUrlMax);

  try {
    await updateDoc(ref, {
      displayName: cleanDisplayName,
      photoURL: cleanPhotoURL,
      role: cleanRole,
      department: clampString(patch.department, FIELD_LIMITS.departmentMax),
      bio: clampString(patch.bio, FIELD_LIMITS.bioMax),
      status: patch.status,
      peerId: cleanPeerId,
      notificationsEnabled: Boolean(patch.notificationsEnabled),
      updatedAt: serverTimestamp(),
    });

    if (email) {
      await syncEmailDirectoryEntry({
        uid,
        email,
        displayName: cleanDisplayName,
        photoURL: cleanPhotoURL,
        role: cleanRole,
        department: patch.department,
        bio: patch.bio,
        status: patch.status,
        peerId: cleanPeerId,
        notificationsEnabled: Boolean(patch.notificationsEnabled),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeContacts(
  uid: string,
  onData: (contacts: PeerContact[]) => void
): Unsubscribe {
  const path = `users/${uid}/contacts`;
  const q = query(
    collection(db, 'users', uid, 'contacts'),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PeerContact[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PeerContact, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addContactRecord(
  uid: string,
  contact: Omit<PeerContact, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/contacts/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'contacts', id), {
      ownerId: uid,
      peerId: sanitizePeerId(contact.peerId),
      name: clampString(contact.name, FIELD_LIMITS.contactNameMax),
      email: normalizeEmail(contact.email || ''),
      role: clampString(contact.role, FIELD_LIMITS.roleMax),
      notes: clampString(contact.notes, FIELD_LIMITS.notesMax),
      favorite: Boolean(contact.favorite),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateContactFavorite(
  uid: string,
  contactId: string,
  favorite: boolean
): Promise<void> {
  const path = `users/${uid}/contacts/${contactId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'contacts', contactId), {
      favorite,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContactRecord(uid: string, contactId: string): Promise<void> {
  const path = `users/${uid}/contacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'contacts', contactId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeClasses(
  uid: string,
  onData: (classes: ScheduledClass[]) => void
): Unsubscribe {
  const path = `users/${uid}/classes`;
  const q = query(
    collection(db, 'users', uid, 'classes'),
    where('ownerId', '==', uid),
    orderBy('startTimeIso', 'asc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ScheduledClass[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ScheduledClass, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createClassRecord(
  uid: string,
  input: Omit<ScheduledClass, 'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = `cls_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/classes/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'classes', id), {
      ownerId: uid,
      title: clampString(input.title, FIELD_LIMITS.classTitleMax),
      subject: clampString(input.subject, FIELD_LIMITS.subjectMax),
      instructor: clampString(input.instructor, FIELD_LIMITS.instructorMax),
      startTimeIso: clampString(input.startTimeIso, FIELD_LIMITS.startTimeIsoMax),
      durationMinutes: Math.round(input.durationMinutes),
      reminderMinutes: Math.round(input.reminderMinutes),
      peerRoomId: sanitizePeerId(input.peerRoomId),
      description: clampString(input.description, FIELD_LIMITS.descriptionMax),
      status: 'scheduled',
      reminderAcked: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateClassDetails(
  uid: string,
  classId: string,
  input: Omit<ScheduledClass, 'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `users/${uid}/classes/${classId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'classes', classId), {
      title: clampString(input.title, FIELD_LIMITS.classTitleMax),
      subject: clampString(input.subject, FIELD_LIMITS.subjectMax),
      instructor: clampString(input.instructor, FIELD_LIMITS.instructorMax),
      startTimeIso: clampString(input.startTimeIso, FIELD_LIMITS.startTimeIsoMax),
      durationMinutes: Math.round(input.durationMinutes),
      reminderMinutes: Math.round(input.reminderMinutes),
      peerRoomId: sanitizePeerId(input.peerRoomId),
      description: clampString(input.description, FIELD_LIMITS.descriptionMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateClassStatus(
  uid: string,
  classId: string,
  status: ClassStatus
): Promise<void> {
  const path = `users/${uid}/classes/${classId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'classes', classId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function ackClassReminder(uid: string, classId: string): Promise<void> {
  const path = `users/${uid}/classes/${classId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'classes', classId), {
      reminderAcked: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClassRecord(uid: string, classId: string): Promise<void> {
  const path = `users/${uid}/classes/${classId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'classes', classId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordChatMetadata(uid: string, msg: ChatMessage): Promise<void> {
  const id = sanitizePeerId(msg.id) || `msg_${Date.now()}`;
  const path = `users/${uid}/messages/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'messages', id), {
      ownerId: uid,
      peerId: sanitizePeerId(msg.peerId),
      sender: msg.sender,
      kind: msg.kind,
      text: clampString(msg.text, FIELD_LIMITS.messageTextMax),
      fileName: clampString(msg.fileName, FIELD_LIMITS.fileNameMax),
      fileSize: Math.min(FIELD_LIMITS.maxFileSizeBytes, Math.max(0, Math.round(msg.fileSize))),
      mimeType: clampString(msg.mimeType, FIELD_LIMITS.mimeTypeMax),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadRecentMessages(uid: string): Promise<ChatMessage[]> {
  const path = `users/${uid}/messages`;
  const q = query(
    collection(db, 'users', uid, 'messages'),
    where('ownerId', '==', uid),
    limit(150)
  );
  try {
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const sender: ChatMessage['sender'] = data.sender === 'peer' ? 'peer' : 'self';
        const rawKind = String(data.kind || 'text');
        const kind: ChatMessage['kind'] =
          rawKind === 'image' || rawKind === 'file' || rawKind === 'system' ? rawKind : 'text';
        const peerId = String(data.peerId || '');
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          peerId,
          sender,
          senderName: sender === 'self' ? 'You' : peerId || 'Peer',
          kind,
          text: String(data.text || ''),
          fileName: String(data.fileName || ''),
          fileSize: Number(data.fileSize || 0),
          mimeType: String(data.mimeType || ''),
          timestampMs: toMillis(data.createdAt) || Date.now(),
        };
      })
      .sort((a, b) => a.timestampMs - b.timestampMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// Whiteboards & Vector Elements
export function subscribeWhiteboards(
  uid: string,
  onData: (boards: Whiteboard[]) => void
): Unsubscribe {
  const path = `users/${uid}/whiteboards`;
  const q = query(
    collection(db, 'users', uid, 'whiteboards'),
    where('ownerId', '==', uid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Whiteboard[] = snapshot.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Whiteboard, 'id'>),
        }))
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createWhiteboardRecord(uid: string, title: string): Promise<string> {
  const id = `wb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/whiteboards/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'whiteboards', id), {
      ownerId: uid,
      title: clampString(title, FIELD_LIMITS.whiteboardTitleMax) || 'Untitled Board',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameWhiteboardRecord(
  uid: string,
  boardId: string,
  title: string
): Promise<void> {
  const path = `users/${uid}/whiteboards/${boardId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'whiteboards', boardId), {
      title: clampString(title, FIELD_LIMITS.whiteboardTitleMax) || 'Untitled Board',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadWhiteboardElements(
  uid: string,
  boardId: string
): Promise<WhiteboardElement[]> {
  const path = `users/${uid}/whiteboards/${boardId}/elements`;
  const q = query(
    collection(db, 'users', uid, 'whiteboards', boardId, 'elements'),
    where('ownerId', '==', uid),
    where('boardId', '==', boardId),
    limit(250)
  );
  try {
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          boardId: String(data.boardId || boardId),
          kind: data.kind as WhiteboardElement['kind'],
          color: String(data.color || '#131619'),
          strokeWidth: Number(data.strokeWidth || 3),
          points: Array.isArray(data.points)
            ? (data.points as WhiteboardElement['points'])
            : [],
          x1: Number(data.x1 || 0),
          y1: Number(data.y1 || 0),
          x2: Number(data.x2 || 0),
          y2: Number(data.y2 || 0),
          text: String(data.text || ''),
          createdAtMs: toMillis(data.createdAt) || Date.now(),
        };
      })
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveWhiteboardElement(
  uid: string,
  boardId: string,
  el: WhiteboardElement
): Promise<void> {
  const elementId = sanitizePeerId(el.id) || `el_${Date.now()}`;
  const path = `users/${uid}/whiteboards/${boardId}/elements/${elementId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'whiteboards', boardId, 'elements', elementId), {
      ownerId: uid,
      boardId,
      kind: el.kind,
      color: clampString(el.color, 24) || '#131619',
      strokeWidth: Math.min(32, Math.max(1, Number(el.strokeWidth) || 3)),
      points: downsamplePoints(el.points || [], FIELD_LIMITS.whiteboardMaxPoints),
      x1: Number.isFinite(el.x1) ? el.x1 : 0,
      y1: Number.isFinite(el.y1) ? el.y1 : 0,
      x2: Number.isFinite(el.x2) ? el.x2 : 0,
      y2: Number.isFinite(el.y2) ? el.y2 : 0,
      text: clampString(el.text || '', FIELD_LIMITS.whiteboardTextMax),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWhiteboardElement(
  uid: string,
  boardId: string,
  elementId: string
): Promise<void> {
  const path = `users/${uid}/whiteboards/${boardId}/elements/${elementId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'whiteboards', boardId, 'elements', elementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearWhiteboardElements(
  uid: string,
  boardId: string,
  elementIds: string[]
): Promise<void> {
  if (elementIds.length === 0) return;
  const path = `users/${uid}/whiteboards/${boardId}/elements`;
  try {
    const batch = writeBatch(db);
    elementIds.slice(0, 400).forEach((elId) => {
      batch.delete(doc(db, 'users', uid, 'whiteboards', boardId, 'elements', elId));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteWhiteboardRecord(uid: string, boardId: string): Promise<void> {
  const path = `users/${uid}/whiteboards/${boardId}`;
  try {
    const elemsSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'whiteboards', boardId, 'elements'),
        where('ownerId', '==', uid),
        where('boardId', '==', boardId),
        limit(400)
      )
    );
    if (!elemsSnap.empty) {
      const batch = writeBatch(db);
      elemsSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'whiteboards', boardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMeetingNoteRecord(uid: string, note: MeetingNote): Promise<void> {
  const noteId = sanitizePeerId(note.id) || `note_${Date.now()}`;
  const path = `users/${uid}/meetingNotes/${noteId}`;
  const ref = doc(db, 'users', uid, 'meetingNotes', noteId);
  const actionItems = note.actionItems
    .slice(0, 40)
    .map((item) => clampString(`${item.done ? '[x]' : '[ ]'} ${item.assignee}: ${item.text}`, 240));

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        roomCode: sanitizePeerId(note.roomCode) || 'room',
        title: clampString(note.title, 120) || 'Meeting Notes',
        summary: clampString(note.summary, 3000),
        actionItems,
        transcript: clampString(note.transcript, 12000),
        participantCount: Math.min(10000, Math.max(1, Math.round(note.participantCount))),
        durationSeconds: Math.min(86400, Math.max(0, Math.round(note.durationSeconds))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await updateDoc(ref, {
      title: clampString(note.title, 120) || 'Meeting Notes',
      summary: clampString(note.summary, 3000),
      actionItems,
      transcript: clampString(note.transcript, 12000),
      participantCount: Math.min(10000, Math.max(1, Math.round(note.participantCount))),
      durationSeconds: Math.min(86400, Math.max(0, Math.round(note.durationSeconds))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadRecentMeetingNotes(uid: string): Promise<MeetingNote[]> {
  const path = `users/${uid}/meetingNotes`;
  const q = query(
    collection(db, 'users', uid, 'meetingNotes'),
    where('ownerId', '==', uid),
    limit(30)
  );
  try {
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawActions = Array.isArray(data.actionItems) ? data.actionItems : [];
        const actionItems = rawActions.map((raw, idx) => {
          const textStr = String(raw || '');
          const done = textStr.startsWith('[x] ');
          const stripped = textStr.replace(/^\[[ x]\]\s*/, '');
          const colonIdx = stripped.indexOf(': ');
          const assignee = colonIdx > 0 ? stripped.slice(0, colonIdx) : 'Participant';
          const text = colonIdx > 0 ? stripped.slice(colonIdx + 2) : stripped;
          return {
            id: `act_${d.id}_${idx}`,
            assignee,
            text,
            done,
          };
        });
        const createdAtMs = toMillis(data.createdAt) || Date.now();
        const updatedAtMs = toMillis(data.updatedAt) || createdAtMs;
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          roomCode: String(data.roomCode || ''),
          title: String(data.title || 'Meeting Notes'),
          summary: String(data.summary || ''),
          keyPoints: [],
          actionItems,
          decisions: [],
          questions: [],
          transcript: String(data.transcript || ''),
          participantNames: [],
          participantCount: Number(data.participantCount || 1),
          durationSeconds: Number(data.durationSeconds || 0),
          createdAtMs,
          updatedAtMs,
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
