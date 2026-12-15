import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProfileForm,
  validateContactForm,
  validateClassForm,
  validateWhiteboardTitle,
  sanitizePeerId,
  normalizeEmail,
  isValidEmailFormat,
  isFourDigitCode,
  isValidPhotoUrl,
  downsamplePoints,
  sanitizeFileName,
  sanitizePeerWhiteboardElement,
  MAX_PEER_FILE_BYTES,
} from './validation';
import {
  getClassTimeState,
  getDueReminders,
  formatCountdown,
  sortClassesByUrgency,
  buildIcsContent,
} from './scheduling';
import {
  formatBytes,
  isImageMimeType,
  generateFourDigitPeerId,
  createPeerIdFromName,
  extractJoinPeerIdFromUrl,
  buildInviteLink,
  isPeerWirePacket,
} from './transfer';
import {
  loadCachedProfile,
  loadLocalMeetingNotes,
  loadRememberedAccounts,
  loadWorkspacePrefs,
  mergeMeetingNotes,
  saveCachedProfile,
  saveLocalMeetingNote,
  saveRememberedAccount,
  saveWorkspacePrefs,
  type StorageLike,
} from './persistence';
import {
  buildMeetingNoteRecord,
  extractAutoNotes,
  formatMeetingNotesMarkdown,
} from './meetingNotes';
import type { CaptionSegment, ScheduledClass, UserProfile } from '../types/workspace';

test('validation enforces Peer ID rules, email normalization, whiteboard titles, and point bounds', () => {
  assert.equal(sanitizePeerId('  Dr. Elena Chen!! '), 'Dr-Elena-Chen');
  assert.equal(normalizeEmail('  Alex.Rivera@Example.COM  '), 'alex.rivera@example.com');
  assert.equal(isValidEmailFormat('alex@example.com'), true);
  assert.equal(isValidEmailFormat('not-an-email'), false);

  const badProfile = validateProfileForm({
    displayName: '  ',
    role: 'Instructor',
    department: 'CS',
    bio: 'Hello',
    peerId: 'ok-peer',
    status: 'available',
  });
  assert.equal(badProfile.ok, false);

  const badPeer = validateContactForm({
    peerId: 'a!',
    name: 'Alex',
    email: '',
    role: 'TA',
    notes: '',
  });
  assert.equal(badPeer.ok, false);

  const badEmailContact = validateContactForm({
    peerId: 'alex-4829',
    name: 'Alex',
    email: 'bad-email',
    role: 'TA',
    notes: '',
  });
  assert.equal(badEmailContact.ok, false);

  const validEmailContact = validateContactForm({
    peerId: 'alex-4829',
    name: 'Alex',
    email: 'Alex@Company.com',
    role: 'TA',
    notes: '',
  });
  assert.equal(validEmailContact.ok, true);
  assert.equal(validEmailContact.sanitized?.email, 'alex@company.com');

  const validClass = validateClassForm({
    title: 'Distributed Systems Seminar',
    subject: 'CS 402',
    instructor: 'Dr. Elena Chen',
    startTimeIso: '2026-12-14T18:00:00.000Z',
    durationMinutes: 60,
    reminderMinutes: 15,
    peerRoomId: 'elena-4829',
    description: 'Consensus protocols & WebRTC mesh',
  });
  assert.equal(validClass.ok, true);
  assert.equal(validClass.sanitized?.durationMinutes, 60);

  assert.equal(validateWhiteboardTitle('  ').ok, false);
  assert.equal(validateWhiteboardTitle('  Sprint Board  ').sanitized, 'Sprint Board');

  const dense = Array.from({ length: 800 }, (_, i) => ({ x: i, y: i * 0.5 }));
  const sampled = downsamplePoints(dense, 350);
  assert.equal(sampled.length, 350);
  assert.equal(sampled[0].x, 0);
  assert.equal(sampled[349].x, 799);
});

test('scheduling detects due reminders, live classes, countdowns, and urgency sorting', () => {
  const nowMs = Date.parse('2026-12-14T10:00:00.000Z');
  const classes: ScheduledClass[] = [
    {
      id: 'c-later',
      ownerId: 'u1',
      title: 'Later Lecture',
      subject: 'MATH 201',
      instructor: 'Marcus',
      startTimeIso: '2026-12-14T12:00:00.000Z',
      durationMinutes: 60,
      reminderMinutes: 10,
      peerRoomId: 'room-later',
      description: '',
      status: 'scheduled',
      reminderAcked: false,
    },
    {
      id: 'c-soon',
      ownerId: 'u1',
      title: 'Imminent Lab',
      subject: 'CS 105',
      instructor: 'Elena',
      startTimeIso: '2026-12-14T10:08:00.000Z',
      durationMinutes: 45,
      reminderMinutes: 15,
      peerRoomId: 'room-soon',
      description: '',
      status: 'scheduled',
      reminderAcked: false,
    },
    {
      id: 'c-live',
      ownerId: 'u1',
      title: 'Active Studio',
      subject: 'DES 301',
      instructor: 'Priya',
      startTimeIso: '2026-12-14T09:45:00.000Z',
      durationMinutes: 45,
      reminderMinutes: 10,
      peerRoomId: 'room-live',
      description: '',
      status: 'scheduled',
      reminderAcked: true,
    },
  ];

  const due = getDueReminders(classes, nowMs);
  assert.deepEqual(
    due.map((c) => c.id),
    ['c-soon']
  );

  assert.equal(getClassTimeState(classes[2], nowMs).state, 'live');
  assert.equal(formatCountdown(classes[1], nowMs), 'In 8m 00s');

  const sorted = sortClassesByUrgency(classes, nowMs);
  assert.deepEqual(
    sorted.map((c) => c.id),
    ['c-live', 'c-soon', 'c-later']
  );

  const ics = buildIcsContent(classes[1]);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:CS 105: Imminent Lab/);
});

test('transfer helpers build short peer IDs, parse invite links, and validate chat + whiteboard packets', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(isImageMimeType('image/png'), true);
  assert.equal(isImageMimeType('application/pdf'), false);

  const randomFour = generateFourDigitPeerId();
  assert.match(randomFour, /^\d{4}$/);
  assert.equal(isFourDigitCode(randomFour), true);
  assert.equal(isFourDigitCode('alex-4829'), false);
  assert.equal(isFourDigitCode('123456'), false);

  const generatedId = createPeerIdFromName('Abdullah Gulrez');
  assert.match(generatedId, /^\d{4}$/);
  assert.equal(createPeerIdFromName('Abdullah Gulrez', '4829'), '4829');

  assert.equal(isValidPhotoUrl('./avatars/avatar-1.svg'), true);
  assert.equal(isValidPhotoUrl('https://example.com/avatar.png'), true);
  assert.equal(isValidPhotoUrl('javascript:alert(1)'), false);

  const link = buildInviteLink('https://example.com', '/Quorum/', '4829');
  assert.equal(link, 'https://example.com/Quorum/?join=4829');
  assert.equal(extractJoinPeerIdFromUrl('?join=4829'), '4829');
  assert.equal(extractJoinPeerIdFromUrl('?join=a'), null);

  assert.equal(
    isPeerWirePacket({
      type: 'text',
      id: 'm1',
      senderPeerId: '4829',
      senderName: 'Alex',
      sentAtMs: 12345,
      text: 'Hello',
    }),
    true
  );
  assert.equal(
    isPeerWirePacket({
      type: 'meeting-signal',
      id: 'sig_1',
      senderPeerId: '4829',
      senderName: 'Alex',
      sentAtMs: 12345,
      signal: 'hand-raise',
    }),
    true
  );
  assert.equal(
    isPeerWirePacket({
      type: 'wb-add',
      id: 'wb_1',
      senderPeerId: '4829',
      senderName: 'Alex',
      sentAtMs: 12345,
      boardId: 'board_1',
    }),
    true
  );
  assert.equal(
    isPeerWirePacket({
      type: 'wb-clear',
      id: 'wb_2',
      senderPeerId: '4829',
      senderName: 'Alex',
      sentAtMs: 12345,
      boardId: 'board_1',
    }),
    true
  );
  assert.equal(isPeerWirePacket({ type: 'unknown' }), false);
});

test('production hardening sanitizes filenames, rejects oversized files, and validates peer whiteboard packets', () => {
  assert.equal(sanitizeFileName('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFileName('..\\.\\report\u0000.pdf'), 'report.pdf');
  assert.equal(sanitizeFileName('   '), 'shared-file');

  assert.equal(
    isPeerWirePacket({
      type: 'file',
      id: 'f1',
      senderPeerId: '4829',
      senderName: 'Alex',
      sentAtMs: 12345,
      fileName: 'notes.pdf',
      fileSize: MAX_PEER_FILE_BYTES + 1,
    }),
    false
  );

  assert.equal(sanitizePeerWhiteboardElement({ kind: 'script' }, 'u1', 'b1'), null);

  const sanitizedEl = sanitizePeerWhiteboardElement(
    {
      id: 'el 1!!',
      kind: 'rect',
      color: 'javascript:alert(1)',
      strokeWidth: 999,
      points: [
        { x: 10, y: 20 },
        { x: Number.NaN, y: 50 },
      ],
      x1: 10,
      y1: 20,
      x2: 999999,
      y2: -999999,
      text: '  Hello Board  ',
    },
    'u1',
    'b1'
  );
  assert.ok(sanitizedEl);
  assert.equal(sanitizedEl.id, 'el-1');
  assert.equal(sanitizedEl.ownerId, 'u1');
  assert.equal(sanitizedEl.boardId, 'b1');
  assert.equal(sanitizedEl.color, '#131619');
  assert.equal(sanitizedEl.strokeWidth, 32);
  assert.equal(sanitizedEl.points.length, 1);
  assert.equal(sanitizedEl.x2, 20000);
  assert.equal(sanitizedEl.y2, -20000);
  assert.equal(sanitizedEl.text, 'Hello Board');
});

test('persistence preserves profiles, multi-user accounts, preferences, and notes across updates', () => {
  const store = new Map<string, string>();
  store.set('custom-other-app-key', 'keep-me-intact');
  const mockStorage: StorageLike = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  };

  const alice: UserProfile = {
    uid: 'uid-alice',
    displayName: 'Alice Lin',
    email: 'alice@example.com',
    photoURL: '',
    peerId: '4120',
    role: 'Host',
    department: 'Design',
    bio: 'Product lead',
    status: 'available',
    notificationsEnabled: true,
    createdAt: null,
    updatedAt: null,
  };
  const bob: UserProfile = {
    uid: 'uid-bob',
    displayName: 'Bob Patel',
    email: 'bob@example.com',
    photoURL: '',
    peerId: '8934',
    role: 'Engineer',
    department: 'Platform',
    bio: 'Systems',
    status: 'available',
    notificationsEnabled: true,
    createdAt: null,
    updatedAt: null,
  };

  saveCachedProfile(alice.uid, alice, mockStorage);
  saveCachedProfile(bob.uid, bob, mockStorage);
  saveRememberedAccount(alice, mockStorage);
  saveRememberedAccount(bob, mockStorage);

  assert.equal(loadCachedProfile('uid-alice', mockStorage)?.peerId, '4120');
  assert.equal(loadCachedProfile('uid-bob', mockStorage)?.peerId, '8934');
  assert.equal(loadRememberedAccounts(mockStorage).length, 2);
  assert.equal(mockStorage.getItem('custom-other-app-key'), 'keep-me-intact');

  const prefs = saveWorkspacePrefs(
    alice.uid,
    { activeView: 'call', captionsEnabled: true, captionLanguage: 'es-ES' },
    mockStorage
  );
  assert.equal(prefs.activeView, 'overview');
  assert.equal(loadWorkspacePrefs(alice.uid, mockStorage).captionsEnabled, true);
  assert.equal(loadWorkspacePrefs(alice.uid, mockStorage).captionLanguage, 'es-ES');

  const localNote = buildMeetingNoteRecord([], {
    noteId: 'note_1',
    ownerId: alice.uid,
    roomCode: '4120',
    title: 'Design Sync',
    participantNames: ['Alice Lin'],
    durationSeconds: 120,
  });
  saveLocalMeetingNote(alice.uid, localNote, mockStorage);
  assert.equal(loadLocalMeetingNotes(alice.uid, mockStorage).length, 1);

  const remoteUpdated = { ...localNote, title: 'Design Sync v2', updatedAtMs: localNote.updatedAtMs + 5000 };
  const merged = mergeMeetingNotes(loadLocalMeetingNotes(alice.uid, mockStorage), [remoteUpdated]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].title, 'Design Sync v2');
});

test('auto-notes extracts decisions, action items, open questions, and markdown', () => {
  const segments: CaptionSegment[] = [
    {
      id: 'c1',
      speakerPeerId: '4120',
      speakerName: 'Alice Lin',
      text: 'We agreed to deploy the GitHub Pages release on Friday morning.',
      timestampMs: 1734200000000,
      isFinal: true,
    },
    {
      id: 'c2',
      speakerPeerId: '8934',
      speakerName: 'Bob Patel',
      text: 'I will prepare the WebRTC mesh stress test tomorrow.',
      timestampMs: 1734200010000,
      isFinal: true,
    },
    {
      id: 'c3',
      speakerPeerId: '4120',
      speakerName: 'Alice Lin',
      text: 'Should we default captions to English US?',
      timestampMs: 1734200020000,
      isFinal: true,
    },
  ];

  const extracted = extractAutoNotes(segments, {
    participantNames: ['Alice Lin', 'Bob Patel'],
    durationSeconds: 185,
  });

  assert.equal(extracted.decisions.length, 1);
  assert.equal(extracted.actionItems.length, 1);
  assert.equal(extracted.questions.length, 1);
  assert.equal(extracted.keyPoints.length, 3);
  assert.match(extracted.transcript, /Alice Lin: We agreed to deploy/);

  const note = buildMeetingNoteRecord(segments, {
    noteId: 'note_sync',
    ownerId: 'uid-alice',
    roomCode: '4120',
    title: 'Release Sync',
    participantNames: ['Alice Lin', 'Bob Patel'],
    durationSeconds: 185,
  });
  const md = formatMeetingNotesMarkdown(note);
  assert.match(md, /# Release Sync/);
  assert.match(md, /## Action Items/);
  assert.match(md, /## Decisions/);
  assert.match(md, /## Open Questions/);

  assert.equal(
    isPeerWirePacket({
      type: 'caption',
      id: 'cap_1',
      senderPeerId: '4120',
      senderName: 'Alice',
      sentAtMs: 12345,
      text: 'Hello room',
      captionFinal: true,
    }),
    true
  );
  assert.equal(
    isPeerWirePacket({
      type: 'room-roster',
      id: 'ros_1',
      senderPeerId: '4120',
      senderName: 'Alice',
      sentAtMs: 12345,
      rosterPeers: [{ peerId: '8934', name: 'Bob' }],
    }),
    true
  );
  assert.equal(
    isPeerWirePacket({
      type: 'room-roster',
      id: 'ros_bad',
      senderPeerId: '4120',
      senderName: 'Alice',
      sentAtMs: 12345,
    }),
    false
  );
});
