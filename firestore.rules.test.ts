import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore rules enforce rules_version 2 and default deny catch-all', () => {
  assert.match(rules, /rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('firestore rules enforce email_verified, PII isolation, and no blanket signed-in reads', () => {
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.doesNotMatch(rules, /allow read: if isSignedIn\(\);/);
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*allow list: if false;/);
  assert.match(rules, /match \/emailDirectory\/\{emailHash\}[\s\S]*allow list: if false;/);
});

test('firestore rules enforce validation helpers, immutable createdAt, terminal state lock, and master gates', () => {
  assert.match(rules, /function isValidUserProfile/);
  assert.match(rules, /function isValidDirectoryEntry/);
  assert.match(rules, /function isValidPeerContact/);
  assert.match(rules, /function isValidScheduledClass/);
  assert.match(rules, /function isValidChatRecord/);
  assert.match(rules, /function isValidWhiteboard/);
  assert.match(rules, /function isValidWhiteboardElement/);
  assert.match(rules, /function isValidMeetingNote/);
  assert.match(rules, /existing\(\)\.status != 'completed'/);
  assert.match(rules, /userExists\(userId\)/);
  assert.match(rules, /boardExists\(userId, boardId\)/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
});
