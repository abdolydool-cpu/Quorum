# Firestore Security Specification

## 1. Data Invariants
1. **Identity Isolation (PII)**: `users/{userId}` holds email and personal profile fields; only `request.auth.uid == userId` with `email_verified == true` may read or write it.
2. **Master Gate**: Subcollections (`contacts`, `classes`, `messages`) require the parent `/users/{userId}` document to exist via `exists(...)` and verify `request.auth.uid == userId`.
3. **Immutable Ownership & Timestamps**: `uid` / `ownerId` and `createdAt` cannot change after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
4. **Terminal State Locking**: A `ScheduledClass` with `status == 'completed'` is locked against further edits.
5. **No Ghost Fields or Oversized Strings**: Every collection enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, and `.size()` caps on every string.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/u1`.
2. Reading another user's `/users/u2` profile (`email` PII leak).
3. Unverified email (`email_verified == false`) attempting profile creation.
4. Spoofed `uid` (`uid: "u2"` inside `/users/u1`).
5. Shadow/ghost field injection (`isAdmin: true`) on `/users/u1` create.
6. Modifying immutable `createdAt` or `uid` during profile update.
7. Invalid `peerId` containing special characters (`"bad peer!@#"`).
8. Oversized string poisoning (> 280 chars in `bio`, > 2000 chars in `text`).
9. Creating a contact under `/users/u1/contacts/c1` when parent `/users/u1` does not exist.
10. Modifying a `ScheduledClass` after `status == 'completed'`.
11. Client-forged `createdAt` timestamp (`createdAt != request.time`).
12. Querying `/users/u1/classes` with mismatched `ownerId` or without owner scope.
