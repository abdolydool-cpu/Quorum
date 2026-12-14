import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ChatMessage,
  ClassStatus,
  PeerContact,
  ScheduledClass,
  UserProfile,
} from '../types/workspace';
import { createPeerIdFromName } from '../utils/transfer';
import { clampString, FIELD_LIMITS, sanitizePeerId } from '../utils/validation';

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      return data;
    }

    const displayName = clampString(
      user.displayName || user.email?.split('@')[0] || 'Workspace Member',
      FIELD_LIMITS.displayNameMax
    );
    const peerId = createPeerIdFromName(displayName, user.uid.slice(0, 6));
    const profilePayload = {
      uid: user.uid,
      email: clampString(user.email || 'member@example.com', FIELD_LIMITS.emailMax),
      displayName,
      photoURL: clampString(user.photoURL || '', FIELD_LIMITS.photoUrlMax),
      role: 'Member',
      department: 'Engineering & Design',
      bio: '',
      status: 'available' as const,
      peerId,
      notificationsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, profilePayload);
    return {
      ...profilePayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Pick<
    UserProfile,
    'displayName' | 'photoURL' | 'role' | 'department' | 'bio' | 'status' | 'peerId' | 'notificationsEnabled'
  >
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      displayName: clampString(patch.displayName, FIELD_LIMITS.displayNameMax),
      photoURL: clampString(patch.photoURL, FIELD_LIMITS.photoUrlMax),
      role: clampString(patch.role, FIELD_LIMITS.roleMax),
      department: clampString(patch.department, FIELD_LIMITS.departmentMax),
      bio: clampString(patch.bio, FIELD_LIMITS.bioMax),
      status: patch.status,
      peerId: sanitizePeerId(patch.peerId),
      notificationsEnabled: Boolean(patch.notificationsEnabled),
      updatedAt: serverTimestamp(),
    });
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

export async function seedSampleWorkspaceForUser(
  uid: string,
  userPeerId: string,
  contacts: Omit<PeerContact, 'id' | 'ownerId'>[],
  classes: Omit<ScheduledClass, 'id' | 'ownerId'>[]
): Promise<void> {
  const batch = writeBatch(db);
  const path = `users/${uid}/seed`;
  try {
    contacts.slice(0, 3).forEach((c, idx) => {
      const id = `seed_contact_${idx + 1}`;
      batch.set(doc(db, 'users', uid, 'contacts', id), {
        ownerId: uid,
        peerId: sanitizePeerId(c.peerId),
        name: clampString(c.name, FIELD_LIMITS.contactNameMax),
        role: clampString(c.role, FIELD_LIMITS.roleMax),
        notes: clampString(c.notes, FIELD_LIMITS.notesMax),
        favorite: Boolean(c.favorite),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    classes.slice(0, 3).forEach((cls, idx) => {
      const id = `seed_class_${idx + 1}`;
      batch.set(doc(db, 'users', uid, 'classes', id), {
        ownerId: uid,
        title: clampString(cls.title, FIELD_LIMITS.classTitleMax),
        subject: clampString(cls.subject, FIELD_LIMITS.subjectMax),
        instructor: clampString(cls.instructor, FIELD_LIMITS.instructorMax),
        startTimeIso: clampString(cls.startTimeIso, FIELD_LIMITS.startTimeIsoMax),
        durationMinutes: cls.durationMinutes,
        reminderMinutes: cls.reminderMinutes,
        peerRoomId: sanitizePeerId(cls.peerRoomId || userPeerId),
        description: clampString(cls.description, FIELD_LIMITS.descriptionMax),
        status: 'scheduled',
        reminderAcked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
