export type Language = 'ar' | 'en' | 'hi';

export type DepartmentId = 'maintenance' | 'installations' | 'ventilation' | 'cooling';

export type NotificationTarget = 'all' | DepartmentId;

export type NotificationPriority = 'normal' | 'urgent';

export type ActiveTab =
  | 'employees'
  | 'add_employee'
  | 'overtime'
  | 'projects'
  | 'attendance'
  | 'notifications'
  | 'settings';

export type ProjectStatus = 'completed' | 'in_progress';

export type ActivityAlertType =
  | 'project_completed'
  | 'project_in_progress'
  | 'attendance_punch'
  | 'overtime_logged'
  | 'employee_added';

export interface NotificationPreferences {
  adminBroadcasts: boolean;
  projectCompletedAlerts: boolean;
  projectInProgressAlerts: boolean;
  attendancePunchAlerts: boolean;
  overtimeAlerts: boolean;
  employeeAddedAlerts: boolean;
  forgotProjectReminder: boolean;
  forgotAttendanceReminder: boolean;
  browserPushEnabled: boolean;
}

export type ShiftType = 'regular' | 'night' | 'holiday';

export type PunchType = 'check_in' | 'check_out';

export type LocationSource = 'gps' | 'manual';

export const ADMIN_BOOTSTRAP_EMAIL = 'alihamdanali2000a@gmail.com';
export const ADMIN_DASHBOARD_UID = 'GXyAT7hcFZRO4D3cdA37B36t6Xn2';

export const SCHEMA_LIMITS = {
  fullNameMin: 2,
  fullNameMax: 100,
  emailMax: 160,
  phoneMax: 24,
  employeeNumberMax: 40,
  employeeNumberPattern: /^[a-zA-Z0-9_-]+$/,
  employeeNameMin: 2,
  employeeNameMax: 120,
  jobTitleMax: 100,
  contractNameMin: 2,
  contractNameMax: 160,
  contractNumberMax: 60,
  locationAreaMax: 100,
  notesMax: 300,
  areaLabelMax: 120,
  notifTitleMin: 2,
  notifTitleMax: 120,
  notifBodyMin: 2,
  notifBodyMax: 600,
  maxProjectAttachments: 10,
  maxAttachmentSizeBytes: 10 * 1024 * 1024,
} as const;

export type UserRole = 'supervisor' | 'senior_manager' | 'admin';

export type ApprovalStatus = 'approved' | 'pending' | 'rejected';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  department: DepartmentId;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  createdAt?: unknown;
}

export interface NotificationMessage {
  id: string;
  title: string;
  body: string;
  targetDepartment: NotificationTarget;
  priority: NotificationPriority;
  senderUid: string;
  senderName: string;
  createdAt?: unknown;
}

export interface ActivityAlert {
  id: string;
  alertType: ActivityAlertType;
  department: DepartmentId;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  actorUid: string;
  actorName: string;
  targetTab: 'projects' | 'attendance' | 'overtime' | 'employees';
  relatedId?: string;
  createdAt?: unknown;
}

export interface ActivationCode {
  id: string;
  code: string;
  department: DepartmentId;
  active: boolean;
  createdByUid: string;
  createdAt?: unknown;
}

export interface Employee {
  id: string;
  employeeNumber: string;
  name: string;
  phone: string;
  jobTitle: string;
  department: DepartmentId;
  baseDailyHours: number;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OvertimeLog {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  department: DepartmentId;
  workDate: string;
  regularHours: number;
  overtimeHours: number;
  shiftType: ShiftType;
  notes: string;
  loggedByUid: string;
  createdAt?: unknown;
}

export interface ProjectTechnician {
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
}

export interface ProjectAttachment {
  name: string;
  url: string;
  storagePath: string;
  contentType: string;
  sizeBytes: number;
  uploadedByUid: string;
  uploadedAtIso: string;
}

export interface CompletedProject {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  technicians?: ProjectTechnician[];
  attachments?: ProjectAttachment[];
  durationLabel?: string;
  contractName: string;
  contractNumber: string;
  department: DepartmentId;
  locationArea: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  locationSource?: LocationSource;
  projectStatus?: ProjectStatus;
  projectMasterId?: string;
  visitTimeLabel?: string;
  completionDate: string;
  notes: string;
  loggedByUid: string;
  createdAt?: unknown;
}

export interface ProjectCatalogItem {
  id: string;
  contractName: string;
  contractNumber: string;
  department: NotificationTarget;
  locationArea: string;
  notes: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceLog {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  department: DepartmentId;
  punchType: PunchType;
  punchDate: string;
  punchTimeLabel: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  areaAr: string;
  areaEn: string;
  locationSource: LocationSource;
  loggedByUid: string;
  createdAt?: unknown;
}

export interface SavedAccountHint {
  identifier: string;
  method: 'email' | 'phone' | 'google';
  fullName: string;
  department: DepartmentId;
  role?: UserRole;
  isAdmin?: boolean;
  lastUsedAt: string;
}

export type PeriodMode = 'day' | 'month' | 'year' | 'all';

export interface MonthlyArchive {
  id: string;
  monthKey: string;
  yearKey: string;
  scopeDepartment: NotificationTarget;
  totalOvertimeHours: number;
  totalRegularHours: number;
  overtimeEntriesCount: number;
  totalProjectsCount: number;
  completedProjectsCount: number;
  inProgressProjectsCount: number;
  totalAttendancePunches: number;
  checkInCount: number;
  checkOutCount: number;
  maintenanceOvertime: number;
  installationsOvertime: number;
  ventilationOvertime: number;
  coolingOvertime: number;
  maintenanceProjects: number;
  installationsProjects: number;
  ventilationProjects: number;
  coolingProjects: number;
  maintenancePunches: number;
  installationsPunches: number;
  ventilationPunches: number;
  coolingPunches: number;
  overtimeResetApplied: boolean;
  resetCutoffMs: number;
  autoGenerated: boolean;
  savedByUid: string;
  savedByName: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

