# Security Specification & TDD Audit (`Quorum`)

## 1. Core Data Invariants
1. Every document read or write (except the explicit non-enumerable `get`-only `/emailDirectory/{emailHash}` lookup for exact SHA-256 email hashes) requires `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
2. `/users/{userId}` holds private user PII (`email`) and settings: `allow list: if false` and `allow get` is strictly owner-only.
3. `/emailDirectory/{emailHash}` stores zero raw email addresses—only `sha256(lowercaseEmail)` as the document ID, plus public workspace routing fields (`ownerId`, `peerId`, `displayName`, `role`, `photoURL`). `allow list: if false` prevents any directory scraping or email enumeration.
4. All `/users/{userId}` subcollections (`contacts`, `classes`, `messages`, `whiteboards`, and `whiteboards/{boardId}/elements`) enforce `userExists(userId)` (plus `boardExists(userId, boardId)` for elements) and validate `ownerId == userId` on writes and `resource.data.ownerId == request.auth.uid` on `list` queries.
5. `createdAt` is immutable and must equal `request.time` on creation; `updatedAt` must equal `request.time` on every creation and update.
6. Completed classes (`existing().status == 'completed'`) are terminally locked against edits.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated read/write** on `/users/u1` or `/emailDirectory/<hash>`.
2. **Unverified email (`email_verified: false`)** creating `/users/u1` or `/emailDirectory/<hash>`.
3. **Cross-user get/list** reading `/users/u2` or listing `/users/u2/contacts`.
4. **Directory list scraping** (`list /emailDirectory`) — blocked by `allow list: if false`.
5. **Directory hijack**: setting `ownerId: "victim"` or updating another user's `/emailDirectory/{emailHash}`.
6. **Shadow field injection**: adding `isAdmin: true` to `/users/u1`, `/emailDirectory/{hash}`, or `/whiteboards/{boardId}`.
7. **Timestamp forgery**: sending client `createdAt` or `updatedAt` != `request.time`.
8. **Immutable field mutation**: changing `createdAt`, `uid`, `ownerId`, or `emailHash` during update.
9. **Path ID poisoning**: >128 char or slash/dot-containing document IDs.
10. **Terminal state bypass**: modifying a `completed` class record.
11. **Oversized whiteboard stroke**: `points.size() > 400` or `text.size() > 500` on `/whiteboards/{b}/elements/{e}`.
12. **Orphaned whiteboard element**: creating `/users/u1/whiteboards/missing/elements/e1` when parent board does not exist.
