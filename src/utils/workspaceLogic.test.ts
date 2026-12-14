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
import type { ScheduledClass } from '../types/workspace';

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
