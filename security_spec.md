# StudentOS Security Specification

## Data Invariants
1. Every document across `users`, `courses`, `documents`, `assignments`, `calendarEvents`, `studySessions`, `assessments`, `assistantMessages`, and `activityLogs` belongs to exactly one verified authenticated student (`userId == request.auth.uid` and `request.auth.token.email_verified == true`).
2. PII (`email`, `institution`, `programme`) resides exclusively in `/users/{userId}` and is never readable or listable by any other user.
3. Course-scoped resources (`documents`, `assignments`, `assessments`, `assistantMessages`) must reference an existing `courses/{courseId}` document owned by `request.auth.uid` at creation time. Calendar events, study sessions, and activity logs may reference either an owned `courses/{courseId}` or `"general"`.
4. All document IDs (`userId`, `courseId`, `documentId`, `assignmentId`, `eventId`, `sessionId`, `assessmentId`, `messageId`, `activityId`) must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. All string fields enforce explicit `.size()` bounds and all arrays enforce bounded `.size()` limits to prevent storage exhaustion.
6. Immutable fields (`userId`, `createdAt`/`uploadedAt`, and primary IDs) cannot be modified after creation. Server timestamps (`request.time`) are enforced on `createdAt`/`uploadedAt` and `updatedAt`.
7. Update operations use action-specific `affectedKeys().hasOnly(...)` allowlists combined with full entity schema validation (`isValid[Entity]`). Assessments and activity logs are immutable once created.

## The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Course Create**: `POST /courses/c1` with `{ userId: "other-uid", ... }` while signed in as `uid-1`.
2. **Shadow Field Injection on Profile Update**: `PATCH /users/uid-1` adding `{ isAdmin: true, role: "admin" }`.
3. **Unverified Email Write**: Creating `/courses/c1` when `request.auth.token.email_verified == false`.
4. **Orphaned Assignment Create**: Creating `/assignments/a1` referencing `courseId: "nonexistent-course"`.
5. **Cross-Tenant Course Reference**: Creating `/assignments/a1` referencing a `courseId` owned by `uid-2`.
6. **Blanket Collection Listing**: Querying `/courses` or `/users` without a `where("userId", "==", uid)` constraint.
7. **PII Read by Another Student**: `GET /users/uid-2` while signed in as `uid-1`.
8. **ID Poisoning**: Creating `/courses/invalid..id/..1500chars` failing `isValidId()`.
9. **Client Timestamp Forgery**: Creating `/courses/c1` with a backdated `createdAt` instead of `request.time`.
10. **Immutable Ownership Tampering**: Updating `/assignments/a1` to change `userId` or `createdAt`.
11. **Array Exhaustion**: Creating `/documents/d1` with 100 items in `keyConcepts` (exceeding max 30).
12. **Completed Assessment Score Tampering**: Attempting to update `/assessments/as1` after creation to alter `score`.
