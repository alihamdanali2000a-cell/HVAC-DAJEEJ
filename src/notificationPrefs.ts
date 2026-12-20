import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import {
  ActivityAlertType,
  DepartmentId,
  NotificationPreferences,
  PunchType,
} from './types';

const PREFS_KEY_PREFIX = 'hvac_dajeej_notif_prefs_v1_';
const SELF_PUNCH_KEY_PREFIX = 'hvac_dajeej_self_punches_v1_';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  adminBroadcasts: true,
  projectCompletedAlerts: true,
  projectInProgressAlerts: true,
  attendancePunchAlerts: true,
  overtimeAlerts: true,
  employeeAddedAlerts: true,
  forgotProjectReminder: true,
  forgotAttendanceReminder: true,
  browserPushEnabled: true,
};

export function getNotificationPrefs(uid?: string): NotificationPreferences {
  if (!uid) return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const raw = localStorage.getItem(`${PREFS_KEY_PREFIX}${uid}`);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return { ...DEFAULT_NOTIFICATION_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefs(
  uid: string | undefined,
  prefs: NotificationPreferences
): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${PREFS_KEY_PREFIX}${uid}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function isAlertTypeEnabled(
  alertType: ActivityAlertType,
  prefs: NotificationPreferences
): boolean {
  switch (alertType) {
    case 'project_completed':
      return prefs.projectCompletedAlerts;
    case 'project_in_progress':
      return prefs.projectInProgressAlerts;
    case 'attendance_punch':
      return prefs.attendancePunchAlerts;
    case 'overtime_logged':
      return prefs.overtimeAlerts;
    case 'employee_added':
      return prefs.employeeAddedAlerts;
    default:
      return true;
  }
}

export function triggerBrowserNotification(
  title: string,
  body: string,
  enabled: boolean
): void {
  if (!enabled) return;
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/assets/aistudio/HVAC_LOGO_NEW_90016b49.jpg',
      });
    }
  } catch {
    // Safe fallback if browser blocks Notification in iframe
  }
}

export async function sendActivityAlert(params: {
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
}): Promise<void> {
  try {
    const cleanActorName = (params.actorName || 'Supervisor').trim().slice(0, 100);
    await addDoc(collection(db, 'activityAlerts'), {
      alertType: params.alertType,
      department: params.department,
      titleAr: params.titleAr.trim().slice(0, 140),
      titleEn: params.titleEn.trim().slice(0, 140),
      bodyAr: params.bodyAr.trim().slice(0, 600),
      bodyEn: params.bodyEn.trim().slice(0, 600),
      actorUid: params.actorUid,
      actorName: cleanActorName.length >= 2 ? cleanActorName : 'Supervisor',
      targetTab: params.targetTab,
      ...(params.relatedId ? { relatedId: params.relatedId.slice(0, 128) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Activity alerts are secondary notifications; never block core workflow
  }
}

export interface SelfPunchRecord {
  employeeId: string;
  employeeName: string;
  punchType: PunchType;
  punchDate: string;
  punchTimeLabel: string;
}

export function recordSelfPunch(uid: string, entry: SelfPunchRecord): void {
  if (!uid) return;
  try {
    const raw = localStorage.getItem(`${SELF_PUNCH_KEY_PREFIX}${uid}`);
    const list: SelfPunchRecord[] = raw ? (JSON.parse(raw) as SelfPunchRecord[]) : [];
    const updated = [entry, ...list].slice(0, 80);
    localStorage.setItem(`${SELF_PUNCH_KEY_PREFIX}${uid}`, JSON.stringify(updated));
  } catch {
    // Ignore storage error
  }
}

export function getTodaySelfPunches(uid: string, todayDate: string): SelfPunchRecord[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${SELF_PUNCH_KEY_PREFIX}${uid}`);
    if (!raw) return [];
    const list = JSON.parse(raw) as SelfPunchRecord[];
    return list.filter((p) => p.punchDate === todayDate);
  } catch {
    return [];
  }
}
