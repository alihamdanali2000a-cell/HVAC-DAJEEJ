import React, { useState } from 'react';
import { CheckCircle2, UserPlus } from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, normalizeKuwaitPhone, OperationType } from '../firebase';
import { DEPARTMENTS, getDepartmentLabel, translations } from '../i18n';
import { sendActivityAlert } from '../notificationPrefs';
import { ActiveTab, DepartmentId, Employee, Language, SCHEMA_LIMITS, UserProfile } from '../types';

interface AddEmployeeViewProps {
  lang: Language;
  profile: UserProfile;
  isAdmin: boolean;
  defaultDepartment: DepartmentId;
  existingEmployees: Employee[];
  onNavigate: (tab: ActiveTab, preselectedEmployeeId?: string) => void;
}

export const AddEmployeeView: React.FC<AddEmployeeViewProps> = ({
  lang,
  profile,
  isAdmin,
  defaultDepartment,
  existingEmployees,
  onNavigate,
}) => {
  const t = translations[lang];

  const [employeeNumber, setEmployeeNumber] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [baseDailyHours, setBaseDailyHours] = useState('8');
  const [selectedDept, setSelectedDept] = useState<DepartmentId>(
    isAdmin ? defaultDepartment : profile.department
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedEmpId, setSavedEmpId] = useState<string | null>(null);

  const targetDept = isAdmin ? selectedDept : profile.department;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedEmpId(null);

    const cleanNum = employeeNumber.trim().toUpperCase();
    if (
      !cleanNum ||
      cleanNum.length > SCHEMA_LIMITS.employeeNumberMax ||
      !SCHEMA_LIMITS.employeeNumberPattern.test(cleanNum)
    ) {
      setErrorMsg(t.errInvalidEmpNumber);
      return;
    }

    if (
      existingEmployees.some(
        (emp) => emp.employeeNumber.toUpperCase() === cleanNum && emp.department === targetDept
      )
    ) {
      setErrorMsg(t.errDuplicateEmpNumber);
      return;
    }

    const cleanName = name.trim();
    if (
      cleanName.length < SCHEMA_LIMITS.employeeNameMin ||
      cleanName.length > SCHEMA_LIMITS.employeeNameMax
    ) {
      setErrorMsg(t.errShortName);
      return;
    }

    let cleanPhone = phone.trim();
    if (cleanPhone) {
      const normalized = normalizeKuwaitPhone(cleanPhone);
      if (normalized.valid) {
        cleanPhone = normalized.e164;
      } else {
        cleanPhone = cleanPhone.slice(0, SCHEMA_LIMITS.phoneMax);
      }
    }

    const parsedHours = Math.min(24, Math.max(1, Number(baseDailyHours) || 8));

    setSubmitting(true);
    try {
      const docRef = await addDoc(collection(db, 'employees'), {
        employeeNumber: cleanNum.slice(0, SCHEMA_LIMITS.employeeNumberMax),
        name: cleanName.slice(0, SCHEMA_LIMITS.employeeNameMax),
        phone: cleanPhone.slice(0, SCHEMA_LIMITS.phoneMax),
        jobTitle: jobTitle.trim().slice(0, SCHEMA_LIMITS.jobTitleMax),
        department: targetDept,
        baseDailyHours: parsedHours,
        ownerUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await sendActivityAlert({
        alertType: 'employee_added',
        department: targetDept,
        titleAr: `إضافة فني/موظف جديد: ${cleanName}`,
        titleEn: `New Employee Added: ${cleanName}`,
        bodyAr: `رقم الموظف: ${cleanNum} · ${getDepartmentLabel(targetDept, 'ar')}${
          jobTitle.trim() ? ` · ${jobTitle.trim()}` : ''
        }`,
        bodyEn: `Emp #: ${cleanNum} · ${getDepartmentLabel(targetDept, 'en')}${
          jobTitle.trim() ? ` · ${jobTitle.trim()}` : ''
        }`,
        actorUid: profile.uid,
        actorName: profile.fullName,
        targetTab: 'employees',
        relatedId: docRef.id,
      });

      setSavedEmpId(docRef.id);
      setEmployeeNumber('');
      setName('');
      setPhone('');
      setJobTitle('');
      setBaseDailyHours('8');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'employees');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="border-b border-slate-200 pb-5 mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{t.addEmpTitle}</h2>
            <p className="text-sm text-slate-600 mt-1">{t.addEmpSubtitle}</p>
          </div>
          <div className="px-3 py-1.5 bg-slate-100 rounded-lg text-xs font-semibold text-slate-800 shrink-0">
            {getDepartmentLabel(targetDept, lang)}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {isAdmin && (
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.departmentFieldLabel} *
              </label>
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value as DepartmentId)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              >
                {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                  <option key={deptId} value={deptId}>
                    {getDepartmentLabel(deptId, lang)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.empNumberLabel} *
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={employeeNumber}
                onChange={(e) => setEmployeeNumber(e.target.value)}
                placeholder={t.empNumberPlaceholder}
                maxLength={SCHEMA_LIMITS.employeeNumberMax}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
              <p className="mt-1 text-xs text-slate-500">{t.empNumberRuleHint}</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.empNameLabel} *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.empNamePlaceholder}
                maxLength={SCHEMA_LIMITS.employeeNameMax}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.empPhoneLabel}
              </label>
              <input
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t.empPhonePlaceholder}
                maxLength={SCHEMA_LIMITS.phoneMax}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.empJobTitleLabel}
              </label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder={t.empJobTitlePlaceholder}
                maxLength={SCHEMA_LIMITS.jobTitleMax}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.empBaseHoursLabel}
              </label>
              <input
                type="number"
                min={1}
                max={24}
                step={0.5}
                value={baseDailyHours}
                onChange={(e) => setBaseDailyHours(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {errorMsg}
            </div>
          )}

          {savedEmpId && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{t.empSavedSuccess}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('overtime', savedEmpId)}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#0A3D73] text-white rounded-md hover:bg-[#08315d]"
                >
                  {t.quickAddOvertime}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('employees')}
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-emerald-300 text-emerald-900 rounded-md hover:bg-emerald-100"
                >
                  {t.navEmployees}
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => onNavigate('employees')}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              {t.navEmployees}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>{t.saveEmployeeBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
