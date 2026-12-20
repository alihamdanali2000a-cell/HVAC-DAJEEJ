import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Fingerprint,
  Globe,
  Lock,
  LogOut,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { getDepartmentLabel, translations } from '../i18n';
import { Language, NotificationPreferences, UserProfile } from '../types';

interface SettingsViewProps {
  lang: Language;
  onToggleLang: () => void;
  profile: UserProfile;
  isAdmin: boolean;
  isApprovedSeniorManager: boolean;
  biometricEnrolled: boolean;
  onEnrollBiometric: () => Promise<void>;
  onLockWithBiometric: () => Promise<void>;
  onSignOut: () => void;
  notifPrefs: NotificationPreferences;
  onUpdateNotifPrefs: (next: NotificationPreferences) => void;
}

type BooleanPrefKey = keyof NotificationPreferences;

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  onToggleLang,
  profile,
  isAdmin,
  isApprovedSeniorManager,
  biometricEnrolled,
  onEnrollBiometric,
  onLockWithBiometric,
  onSignOut,
  notifPrefs,
  onUpdateNotifPrefs,
}) => {
  const t = translations[lang];
  const [browserPermission, setBrowserPermission] = useState<string>(() => {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        return Notification.permission;
      }
    } catch {
      // Ignore
    }
    return 'unsupported';
  });

  const handleTogglePref = (key: BooleanPrefKey) => {
    onUpdateNotifPrefs({
      ...notifPrefs,
      [key]: !notifPrefs[key],
    });
  };

  const handleSetAll = (value: boolean) => {
    onUpdateNotifPrefs({
      adminBroadcasts: value,
      projectCompletedAlerts: value,
      projectInProgressAlerts: value,
      attendancePunchAlerts: value,
      overtimeAlerts: value,
      employeeAddedAlerts: value,
      forgotProjectReminder: value,
      forgotAttendanceReminder: value,
      browserPushEnabled: value,
    });
  };

  const handleRequestBrowserPermission = async () => {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const res = await Notification.requestPermission();
        setBrowserPermission(res);
      }
    } catch {
      // Ignore if blocked in iframe
    }
  };

  const canReceiveTeamAlerts = isAdmin || isApprovedSeniorManager;

  const prefItems: {
    key: BooleanPrefKey;
    label: string;
    desc: string;
    managementOnly?: boolean;
  }[] = [
    {
      key: 'adminBroadcasts',
      label: t.prefAdminBroadcasts,
      desc: t.prefAdminBroadcastsDesc,
    },
    {
      key: 'forgotProjectReminder',
      label: t.prefForgotProject,
      desc: t.prefForgotProjectDesc,
    },
    {
      key: 'forgotAttendanceReminder',
      label: t.prefForgotAttendance,
      desc: t.prefForgotAttendanceDesc,
    },
    {
      key: 'projectCompletedAlerts',
      label: t.prefProjectCompleted,
      desc: t.prefProjectCompletedDesc,
      managementOnly: true,
    },
    {
      key: 'projectInProgressAlerts',
      label: t.prefProjectInProgress,
      desc: t.prefProjectInProgressDesc,
      managementOnly: true,
    },
    {
      key: 'attendancePunchAlerts',
      label: t.prefAttendancePunch,
      desc: t.prefAttendancePunchDesc,
      managementOnly: true,
    },
    {
      key: 'overtimeAlerts',
      label: t.prefOvertime,
      desc: t.prefOvertimeDesc,
      managementOnly: true,
    },
    {
      key: 'employeeAddedAlerts',
      label: t.prefEmployeeAdded,
      desc: t.prefEmployeeAddedDesc,
      managementOnly: true,
    },
    {
      key: 'browserPushEnabled',
      label: t.prefBrowserPush,
      desc: t.prefBrowserPushDesc,
    },
  ];

  const visiblePrefItems = prefItems.filter(
    (item) => !item.managementOnly || canReceiveTeamAlerts
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-sky-50 border border-[#0A3D73]/15 rounded-xl text-[#0A3D73] shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t.settingsTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{t.settingsSubtitle}</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Account, Language, Biometric & Sign Out */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="border-b border-slate-200 pb-3.5">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0A3D73]" />
              <span>{t.settingsAccountSection}</span>
            </h3>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
            <div className="text-sm font-bold text-slate-900">{profile.fullName}</div>
            <div className="text-xs font-semibold text-[#0A3D73]">
              {isAdmin
                ? t.adminRoleBadge
                : isApprovedSeniorManager
                ? t.seniorManagerBadge
                : getDepartmentLabel(profile.department, lang)}
            </div>
            <div className="text-xs font-mono text-slate-500" dir="ltr">
              {profile.phone || profile.email}
            </div>
          </div>

          {/* Language Switch */}
          <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100">
            <div>
              <div className="text-sm font-semibold text-slate-900">{t.settingsLanguageLabel}</div>
              <div className="text-xs text-slate-500">
                {lang === 'ar' ? 'العربية / English' : 'English / العربية'}
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/25 rounded-lg transition-colors whitespace-nowrap"
            >
              <Globe className="w-4 h-4" />
              <span>{t.switchLang}</span>
            </button>
          </div>

          {/* Biometric Lock */}
          <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100">
            <div>
              <div className="text-sm font-semibold text-slate-900">{t.settingsBiometricTitle}</div>
              <div className="text-xs text-slate-500">
                {biometricEnrolled ? t.biometricActiveLabel : t.biometricEnrollBtn}
              </div>
            </div>
            {!biometricEnrolled ? (
              <button
                type="button"
                onClick={onEnrollBiometric}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/25 rounded-lg transition-colors whitespace-nowrap"
              >
                <Fingerprint className="w-4 h-4" />
                <span>{t.biometricEnrollBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onLockWithBiometric}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Lock className="w-4 h-4 text-[#0A3D73]" />
                <span>{t.lockWithBiometricBtn}</span>
              </button>
            )}
          </div>

          {/* Sign Out */}
          <div className="pt-1 space-y-2.5">
            <p className="text-xs text-slate-500">{t.settingsSignOutDesc}</p>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.signOutBtn}</span>
            </button>
          </div>
        </section>

        {/* Granular Notification Settings */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#0A3D73]" />
                  <span>{t.settingsNotifTitle}</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">{t.settingsNotifSubtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSetAll(true)}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg"
                >
                  {t.enableAllNotifsBtn}
                </button>
                <button
                  type="button"
                  onClick={() => handleSetAll(false)}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                >
                  {t.muteAllNotifsBtn}
                </button>
              </div>
            </div>

            {browserPermission !== 'unsupported' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                {browserPermission === 'granted' ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t.browserNotifGranted}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleRequestBrowserPermission}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/25 rounded-lg"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{t.enableBrowserNotifBtn}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-200">
            {visiblePrefItems.map((item) => {
              const enabled = notifPrefs[item.key];
              return (
                <div
                  key={item.key}
                  className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{item.label}</span>
                      <span
                        className={`text-[11px] font-bold ${
                          enabled ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {enabled ? t.notifAllowedLabel : t.notifMutedLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => handleTogglePref(item.key)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      enabled ? 'bg-[#0A3D73]' : 'bg-slate-300'
                    }`}
                  >
                    <span className="sr-only">{item.label}</span>
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        enabled
                          ? lang === 'ar'
                            ? '-translate-x-6'
                            : 'translate-x-6'
                          : lang === 'ar'
                          ? '-translate-x-1'
                          : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          {!notifPrefs.adminBroadcasts && !notifPrefs.forgotProjectReminder && !notifPrefs.forgotAttendanceReminder && (
            <div className="px-6 py-3 bg-amber-50 border-t border-amber-200 text-xs text-amber-800 flex items-center gap-2">
              <BellOff className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'بعض التنبيهات موقوفة حالياً. يمكنك إعادة تفعيلها في أي وقت من المفاتيح أعلاه.'
                  : 'Some alerts are currently muted. You can re-enable them anytime above.'}
              </span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
