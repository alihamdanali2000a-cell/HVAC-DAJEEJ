/**
 * Security Rule Verification Specification (Dirty Dozen Adversarial Suite)
 * Matches security_spec.md and firestore.rules invariants.
 * Run against Firebase Emulator when available.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Cross-Department Employee Read', collection: 'employees', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-Department Overtime Write', collection: 'overtimeLogs', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Department Escalation / Switching', collection: 'users', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Role Self-Escalation', collection: 'users', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'PII Scraping', collection: 'users', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Shadow Field Injection', collection: 'employees', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Identity Spoofing', collection: 'employees', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Orphaned Overtime Record', collection: 'overtimeLogs', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Timestamp Forgery', collection: 'attendanceLogs', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Path Variable ID Poisoning', collection: 'employees', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Oversized String Exhaustion', collection: 'completedProjects', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Unauthenticated List Query', collection: 'employees', expected: 'PERMISSION_DENIED' },
];
