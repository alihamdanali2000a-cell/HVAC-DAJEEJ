# Security Specification — HVAC Dajeej

## 1. Data Invariants
1. **Strict Department Isolation & Senior Manager Approval Gate**: Supervisor accounts (`/users/{uid}` with `role: 'supervisor'`) are bound to a single immutable `department` and can only read/write records in that department. Senior Manager accounts (`role: 'senior_manager'`) must be created with `approvalStatus: 'pending'` and have zero data access until an Admin sets `approvalStatus: 'approved'`, granting cross-department read access (`get`, `list`).
2. **PII Isolation**: `/users/{uid}` stores `email` and `phone`. Only `request.auth.uid == userId` or Admin may read that document; `list` on `/users` and `approvalStatus` updates are restricted strictly to Admin.
3. **Referential Integrity**: Every `overtimeLogs`, `completedProjects`, and `attendanceLogs` write verifies via `exists()` and `get()` that `employeeId` exists in `/employees` and belongs to the same `department`.
4. **Temporal & Ownership Immutability**: `createdAt` must equal `request.time` on creation and remain unchanged on updates; `ownerUid` / `loggedByUid` must equal `request.auth.uid` on creation and remain immutable.
5. **No Shadow Fields or Oversized Strings**: Every collection enforces `keys().hasAll(...) && keys().hasOnly(...)`, strict regex ID checks (`^[a-zA-Z0-9_\\-]+$`), and explicit `.size()` bounds on all strings.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Department Employee Read**: Maintenance supervisor attempts `get` or `list` on an employee with `department: "installations"`.
2. **Cross-Department Overtime Write**: Maintenance supervisor attempts to create an `overtimeLogs` document for an employee whose `/employees/{id}.department` is `"ventilation"`.
3. **Department Escalation / Switching**: Supervisor attempts to update their own `/users/{uid}` document to change `department` from `"maintenance"` to `"installations"`.
4. **Role Self-Escalation / Self-Approval**: User attempts to create `/users/{uid}` with `role: "admin"` or `role: "senior_manager"` with `approvalStatus: "approved"`, or update their own `approvalStatus` from `"pending"` to `"approved"`.
5. **PII Scraping**: Non-admin signed-in user attempts `list` on `/users` or `get` on `/users/{otherUid}`.
6. **Shadow Field Injection**: Supervisor creates an employee with an extra undeclared field `isApproved: true`.
7. **Identity Spoofing**: Supervisor creates an employee with `ownerUid: "another-uid"`.
8. **Orphaned Overtime Record**: Supervisor creates an `overtimeLogs` document referencing a non-existent `employeeId`.
9. **Timestamp Forgery**: Supervisor creates an attendance log with a backdated `createdAt` instead of `request.time`.
10. **Path Variable ID Poisoning**: Request uses a document ID exceeding 128 chars or containing `$` / spaces.
11. **Oversized String Exhaustion**: Supervisor submits `notes` exceeding 300 chars or `contractName` exceeding 160 chars.
12. **Unauthenticated List Query**: Unauthenticated client attempts `list` on `/employees` or `/attendanceLogs`.
