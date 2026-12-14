import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProfileForm,
  validateContactForm,
  validateClassForm,
  sanitizePeerId,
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
  createPeerIdFromName,
  isPeerWirePacket,
} from './transfer';
import type { ScheduledClass } from '../types/workspace';

test('validation enforces Peer ID rules and field limits', () => {
  assert.equal(sanitizePeerId('  Dr. Elena Chen!! '), 'Dr-Elena-Chen');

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
    role: 'TA',
    notes: '',
  });
  assert.equal(badPeer.ok, false);

  const validClass = validateClassForm({
    title: 'Distributed Systems Seminar',
    subject: 'CS 402',
    instructor: 'Dr. Elena Chen',
    startTimeIso: '2026-12-14T18:00:00.000Z',
    durationMinutes: 60,
    reminderMinutes: 15,
    peerRoomId: 'quorum-elena-room',
    description: 'Consensus protocols & WebRTC mesh',
  });
  assert.equal(validClass.ok, true);
  assert.equal(validClass.sanitized?.durationMinutes, 60);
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

test('transfer helpers format sizes, build safe peer IDs, and validate packets', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(isImageMimeType('image/png'), true);
  assert.equal(isImageMimeType('application/pdf'), false);

  const generatedId = createPeerIdFromName('Abdullah Gulrez', '9912');
  assert.match(generatedId, /^[a-zA-Z0-9_-]+$/);

  assert.equal(
    isPeerWirePacket({
      type: 'text',
      id: 'm1',
      senderPeerId: 'peer-1',
      senderName: 'Elena',
      sentAtMs: 12345,
      text: 'Hello',
    }),
    true
  );
  assert.equal(isPeerWirePacket({ type: 'unknown' }), false);
});
