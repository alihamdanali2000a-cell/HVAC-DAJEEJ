package com.ali.hvacdajeej.utils;

import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.FileProvider;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.AttendanceLog;
import com.ali.hvacdajeej.models.CompletedProject;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.MonthlyArchive;
import com.ali.hvacdajeej.models.OvertimeLog;
import com.google.firebase.Timestamp;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class ReportAndArchiveHelper {

    public static final String PERIOD_DAY = "day";
    public static final String PERIOD_MONTH = "month";
    public static final String PERIOD_YEAR = "year";
    public static final String PERIOD_ALL = "all";

    public interface ArchiveCallback {
        void onComplete(boolean success, @Nullable String error);
    }

    public static final class ActiveMonthOvertime {
        public final String monthKey;
        public final double activeHours;
        public final int activeEntries;
        public final boolean resetApplied;
        public final long resetCutoffMs;

        public ActiveMonthOvertime(String monthKey, double activeHours, int activeEntries,
                                   boolean resetApplied, long resetCutoffMs) {
            this.monthKey = monthKey;
            this.activeHours = activeHours;
            this.activeEntries = activeEntries;
            this.resetApplied = resetApplied;
            this.resetCutoffMs = resetCutoffMs;
        }
    }

    public static final class DeptRow {
        public final String deptId;
        public final String label;
        public double overtimeHours;
        public double regularHours;
        public int overtimeEntries;
        public int projectsCount;
        public int completedProjects;
        public int inProgressProjects;
        public int attendanceCount;
        public int checkInCount;
        public int checkOutCount;

        public DeptRow(String deptId, String label) {
            this.deptId = deptId;
            this.label = label;
        }
    }

    private ReportAndArchiveHelper() {
    }

    public static String getTodayDateStr() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().getTime());
    }

    public static String getCurrentMonthKey() {
        return new SimpleDateFormat("yyyy-MM", Locale.US).format(Calendar.getInstance().getTime());
    }

    public static String getCurrentYearKey() {
        return new SimpleDateFormat("yyyy", Locale.US).format(Calendar.getInstance().getTime());
    }

    public static boolean matchesPeriod(@Nullable String dateStr, String mode,
                                        String selectedDay, String selectedMonth, String selectedYear) {
        if (PERIOD_ALL.equals(mode)) return true;
        if (dateStr == null || dateStr.isEmpty()) return false;
        if (PERIOD_DAY.equals(mode)) return dateStr.equals(selectedDay);
        if (PERIOD_MONTH.equals(mode)) return dateStr.startsWith(selectedMonth);
        if (PERIOD_YEAR.equals(mode)) return dateStr.startsWith(selectedYear);
        return true;
    }

    public static List<OvertimeLog> parseOvertimeDocs(List<DocumentSnapshot> docs) {
        List<OvertimeLog> list = new ArrayList<>();
        for (DocumentSnapshot d : docs) {
            OvertimeLog log = new OvertimeLog();
            log.id = d.getId();
            log.employeeId = d.getString("employeeId");
            log.employeeNumber = d.getString("employeeNumber");
            log.employeeName = d.getString("employeeName");
            log.department = d.getString("department");
            log.workDate = d.getString("workDate");
            Double reg = d.getDouble("regularHours");
            Double ot = d.getDouble("overtimeHours");
            log.regularHours = reg != null ? reg : 0.0;
            log.overtimeHours = ot != null ? ot : 0.0;
            log.shiftType = d.getString("shiftType");
            log.notes = d.getString("notes");
            Timestamp ts = d.getTimestamp("createdAt");
            log.createdAt = ts;
            log.createdAtMillis = ts != null ? ts.toDate().getTime() : 0L;
            list.add(log);
        }
        Collections.sort(list, (a, b) -> String.valueOf(b.workDate).compareTo(String.valueOf(a.workDate)));
        return list;
    }

    @SuppressWarnings("unchecked")
    public static List<CompletedProject> parseProjectDocs(List<DocumentSnapshot> docs) {
        List<CompletedProject> list = new ArrayList<>();
        for (DocumentSnapshot d : docs) {
            CompletedProject p = new CompletedProject();
            p.id = d.getId();
            p.employeeId = d.getString("employeeId");
            p.employeeNumber = d.getString("employeeNumber");
            p.employeeName = d.getString("employeeName");
            Object rawTechs = d.get("technicians");
            if (rawTechs instanceof List<?>) {
                for (Object item : (List<?>) rawTechs) {
                    if (item instanceof Map<?, ?>) {
                        p.technicians.add((Map<String, Object>) item);
                    }
                }
            }
            p.durationLabel = d.getString("durationLabel");
            p.contractName = d.getString("contractName");
            p.contractNumber = d.getString("contractNumber");
            p.department = d.getString("department");
            p.locationArea = d.getString("locationArea");
            p.latitude = d.getDouble("latitude");
            p.longitude = d.getDouble("longitude");
            p.accuracyMeters = d.getDouble("accuracyMeters");
            p.locationSource = d.getString("locationSource");
            p.completionDate = d.getString("completionDate");
            String st = d.getString("projectStatus");
            p.projectStatus = "in_progress".equals(st) ? "in_progress" : "completed";
            p.projectMasterId = d.getString("projectMasterId");
            p.visitTimeLabel = d.getString("visitTimeLabel");
            p.notes = d.getString("notes");
            list.add(p);
        }
        Collections.sort(list, (a, b) -> String.valueOf(b.completionDate).compareTo(String.valueOf(a.completionDate)));
        return list;
    }

    public static List<AttendanceLog> parseAttendanceDocs(List<DocumentSnapshot> docs) {
        List<AttendanceLog> list = new ArrayList<>();
        for (DocumentSnapshot d : docs) {
            AttendanceLog log = new AttendanceLog();
            log.id = d.getId();
            log.employeeId = d.getString("employeeId");
            log.employeeNumber = d.getString("employeeNumber");
            log.employeeName = d.getString("employeeName");
            log.department = d.getString("department");
            log.punchType = d.getString("punchType");
            log.punchDate = d.getString("punchDate");
            log.punchTimeLabel = d.getString("punchTimeLabel");
            Double lat = d.getDouble("latitude");
            Double lng = d.getDouble("longitude");
            Double acc = d.getDouble("accuracyMeters");
            log.latitude = lat != null ? lat : 0.0;
            log.longitude = lng != null ? lng : 0.0;
            log.accuracyMeters = acc != null ? acc : 0.0;
            log.areaAr = d.getString("areaAr");
            log.areaEn = d.getString("areaEn");
            log.locationSource = d.getString("locationSource");
            list.add(log);
        }
        Collections.sort(list, (a, b) -> String.valueOf(b.punchDate).compareTo(String.valueOf(a.punchDate)));
        return list;
    }

    public static List<MonthlyArchive> parseArchiveDocs(List<DocumentSnapshot> docs) {
        List<MonthlyArchive> list = new ArrayList<>();
        for (DocumentSnapshot d : docs) {
            MonthlyArchive a = new MonthlyArchive();
            a.id = d.getId();
            a.monthKey = d.getString("monthKey");
            a.yearKey = d.getString("yearKey");
            a.scopeDepartment = d.getString("scopeDepartment");
            a.totalOvertimeHours = getDoubleVal(d, "totalOvertimeHours");
            a.totalRegularHours = getDoubleVal(d, "totalRegularHours");
            a.overtimeEntryCount = getIntVal(d, "overtimeEntryCount");
            a.totalProjectsCount = getIntVal(d, "totalProjectsCount");
            a.completedProjectsCount = getIntVal(d, "completedProjectsCount");
            a.inProgressProjectsCount = getIntVal(d, "inProgressProjectsCount");
            a.totalAttendanceCount = getIntVal(d, "totalAttendanceCount");
            a.checkInCount = getIntVal(d, "checkInCount");
            a.checkOutCount = getIntVal(d, "checkOutCount");
            a.deptOvertimeMaintenance = getDoubleVal(d, "deptOvertimeMaintenance");
            a.deptOvertimeInstallations = getDoubleVal(d, "deptOvertimeInstallations");
            a.deptOvertimeVentilation = getDoubleVal(d, "deptOvertimeVentilation");
            a.deptOvertimeCooling = getDoubleVal(d, "deptOvertimeCooling");
            a.deptProjectsMaintenance = getIntVal(d, "deptProjectsMaintenance");
            a.deptProjectsInstallations = getIntVal(d, "deptProjectsInstallations");
            a.deptProjectsVentilation = getIntVal(d, "deptProjectsVentilation");
            a.deptProjectsCooling = getIntVal(d, "deptProjectsCooling");
            a.deptAttendanceMaintenance = getIntVal(d, "deptAttendanceMaintenance");
            a.deptAttendanceInstallations = getIntVal(d, "deptAttendanceInstallations");
            a.deptAttendanceVentilation = getIntVal(d, "deptAttendanceVentilation");
            a.deptAttendanceCooling = getIntVal(d, "deptAttendanceCooling");
            Boolean reset = d.getBoolean("overtimeResetApplied");
            a.overtimeResetApplied = reset != null && reset;
            Long cutoff = d.getLong("resetCutoffMs");
            a.resetCutoffMs = cutoff != null ? cutoff : 0L;
            Boolean autoGen = d.getBoolean("autoGenerated");
            a.autoGenerated = autoGen != null && autoGen;
            a.savedByUid = d.getString("savedByUid");
            a.savedByName = d.getString("savedByName");
            a.createdAt = d.getTimestamp("createdAt");
            a.updatedAt = d.getTimestamp("updatedAt");
            list.add(a);
        }
        Collections.sort(list, (x, y) -> String.valueOf(y.monthKey).compareTo(String.valueOf(x.monthKey)));
        return list;
    }

    private static double getDoubleVal(DocumentSnapshot d, String key) {
        Double v = d.getDouble(key);
        return v != null ? v : 0.0;
    }

    private static int getIntVal(DocumentSnapshot d, String key) {
        Long v = d.getLong(key);
        return v != null ? v.intValue() : 0;
    }

    public static ActiveMonthOvertime computeActiveMonthOvertime(List<OvertimeLog> logs,
                                                                 List<MonthlyArchive> archives) {
        String currentMonth = getCurrentMonthKey();
        long cutoffMs = 0L;
        boolean resetApplied = false;
        if (archives != null) {
            for (MonthlyArchive a : archives) {
                if (currentMonth.equals(a.monthKey)
                        && ("all".equals(a.scopeDepartment) || a.scopeDepartment == null)
                        && a.overtimeResetApplied) {
                    resetApplied = true;
                    cutoffMs = a.resetCutoffMs;
                    break;
                }
            }
        }
        double sum = 0.0;
        int count = 0;
        for (OvertimeLog log : logs) {
            if (log.workDate != null && log.workDate.startsWith(currentMonth)) {
                if (cutoffMs > 0L && (log.createdAtMillis == 0L || log.createdAtMillis <= cutoffMs)) {
                    continue;
                }
                sum += log.overtimeHours;
                count++;
            }
        }
        return new ActiveMonthOvertime(currentMonth, sum, count, resetApplied, cutoffMs);
    }

    public static List<DeptRow> buildDepartmentBreakdown(
            boolean isAr,
            List<OvertimeLog> overtimeLogs,
            List<CompletedProject> projects,
            List<AttendanceLog> attendanceLogs,
            String mode, String day, String month, String year) {
        List<DeptRow> rows = new ArrayList<>();
        Map<String, DeptRow> map = new HashMap<>();
        for (Department d : Department.values()) {
            DeptRow r = new DeptRow(d.id, d.getLabel(isAr));
            rows.add(r);
            map.put(d.id, r);
        }
        for (OvertimeLog log : overtimeLogs) {
            if (!matchesPeriod(log.workDate, mode, day, month, year)) continue;
            DeptRow r = map.get(log.department);
            if (r != null) {
                r.overtimeHours += log.overtimeHours;
                r.regularHours += log.regularHours;
                r.overtimeEntries++;
            }
        }
        for (CompletedProject p : projects) {
            if (!matchesPeriod(p.completionDate, mode, day, month, year)) continue;
            DeptRow r = map.get(p.department);
            if (r != null) {
                r.projectsCount++;
                if (p.isInProgress()) r.inProgressProjects++;
                else r.completedProjects++;
            }
        }
        for (AttendanceLog a : attendanceLogs) {
            if (!matchesPeriod(a.punchDate, mode, day, month, year)) continue;
            DeptRow r = map.get(a.department);
            if (r != null) {
                r.attendanceCount++;
                if ("check_in".equals(a.punchType)) r.checkInCount++;
                else r.checkOutCount++;
            }
        }
        return rows;
    }

    public static void saveMonthlyArchive(
            @NonNull String monthKey,
            List<OvertimeLog> overtimeLogs,
            List<CompletedProject> projects,
            List<AttendanceLog> attendanceLogs,
            @NonNull String savedByUid,
            @NonNull String savedByName,
            boolean resetOvertime,
            boolean autoGenerated,
            @Nullable ArchiveCallback callback) {
        if (!monthKey.matches("^\\d{4}-\\d{2}$")) {
            if (callback != null) callback.onComplete(false, "Invalid monthKey");
            return;
        }
        String yearKey = monthKey.substring(0, 4);
        String scopeDept = "all";
        String docId = monthKey + "_" + scopeDept;

        double totalOt = 0.0, totalReg = 0.0;
        int otCount = 0;
        double otMaint = 0.0, otInst = 0.0, otVent = 0.0, otCool = 0.0;
        for (OvertimeLog o : overtimeLogs) {
            if (o.workDate == null || !o.workDate.startsWith(monthKey)) continue;
            otCount++;
            totalOt += o.overtimeHours;
            totalReg += o.regularHours;
            if ("maintenance".equals(o.department)) otMaint += o.overtimeHours;
            else if ("installations".equals(o.department)) otInst += o.overtimeHours;
            else if ("ventilation".equals(o.department)) otVent += o.overtimeHours;
            else if ("cooling".equals(o.department)) otCool += o.overtimeHours;
        }

        int totalProj = 0, compProj = 0, progProj = 0;
        int pMaint = 0, pInst = 0, pVent = 0, pCool = 0;
        for (CompletedProject p : projects) {
            if (p.completionDate == null || !p.completionDate.startsWith(monthKey)) continue;
            totalProj++;
            if (p.isInProgress()) progProj++;
            else compProj++;
            if ("maintenance".equals(p.department)) pMaint++;
            else if ("installations".equals(p.department)) pInst++;
            else if ("ventilation".equals(p.department)) pVent++;
            else if ("cooling".equals(p.department)) pCool++;
        }

        int totalAtt = 0, inCount = 0, outCount = 0;
        int aMaint = 0, aInst = 0, aVent = 0, aCool = 0;
        for (AttendanceLog a : attendanceLogs) {
            if (a.punchDate == null || !a.punchDate.startsWith(monthKey)) continue;
            totalAtt++;
            if ("check_in".equals(a.punchType)) inCount++;
            else outCount++;
            if ("maintenance".equals(a.department)) aMaint++;
            else if ("installations".equals(a.department)) aInst++;
            else if ("ventilation".equals(a.department)) aVent++;
            else if ("cooling".equals(a.department)) aCool++;
        }

        long resetCutoffMs = resetOvertime ? System.currentTimeMillis() : 0L;

        Map<String, Object> fields = new HashMap<>();
        fields.put("totalOvertimeHours", totalOt);
        fields.put("totalRegularHours", totalReg);
        fields.put("overtimeEntryCount", otCount);
        fields.put("totalProjectsCount", totalProj);
        fields.put("completedProjectsCount", compProj);
        fields.put("inProgressProjectsCount", progProj);
        fields.put("totalAttendanceCount", totalAtt);
        fields.put("checkInCount", inCount);
        fields.put("checkOutCount", outCount);
        fields.put("deptOvertimeMaintenance", otMaint);
        fields.put("deptOvertimeInstallations", otInst);
        fields.put("deptOvertimeVentilation", otVent);
        fields.put("deptOvertimeCooling", otCool);
        fields.put("deptProjectsMaintenance", pMaint);
        fields.put("deptProjectsInstallations", pInst);
        fields.put("deptProjectsVentilation", pVent);
        fields.put("deptProjectsCooling", pCool);
        fields.put("deptAttendanceMaintenance", aMaint);
        fields.put("deptAttendanceInstallations", aInst);
        fields.put("deptAttendanceVentilation", aVent);
        fields.put("deptAttendanceCooling", aCool);
        fields.put("overtimeResetApplied", resetOvertime);
        fields.put("resetCutoffMs", resetCutoffMs);
        fields.put("autoGenerated", autoGenerated);
        fields.put("savedByUid", savedByUid);
        fields.put("savedByName", savedByName);
        fields.put("updatedAt", FieldValue.serverTimestamp());

        DocumentReference docRef = FirebaseManager.monthlyArchivesRef().document(docId);
        docRef.get().addOnSuccessListener(snap -> {
            if (snap.exists()) {
                docRef.update(fields)
                        .addOnSuccessListener(unused -> {
                            if (callback != null) callback.onComplete(true, null);
                        })
                        .addOnFailureListener(e -> {
                            if (callback != null) callback.onComplete(false, e.getLocalizedMessage());
                        });
            } else {
                fields.put("monthKey", monthKey);
                fields.put("yearKey", yearKey);
                fields.put("scopeDepartment", scopeDept);
                fields.put("createdAt", FieldValue.serverTimestamp());
                docRef.set(fields)
                        .addOnSuccessListener(unused -> {
                            if (callback != null) callback.onComplete(true, null);
                        })
                        .addOnFailureListener(e -> {
                            if (callback != null) callback.onComplete(false, e.getLocalizedMessage());
                        });
            }
        }).addOnFailureListener(e -> {
            if (callback != null) callback.onComplete(false, e.getLocalizedMessage());
        });
    }

    public static void autoArchiveCompletedPastMonths(
            List<OvertimeLog> overtimeLogs,
            List<CompletedProject> projects,
            List<AttendanceLog> attendanceLogs,
            List<MonthlyArchive> existingArchives,
            @NonNull String savedByUid,
            @NonNull String savedByName) {
        String currentMonth = getCurrentMonthKey();
        Set<String> pastMonths = new HashSet<>();
        for (OvertimeLog o : overtimeLogs) {
            if (o.workDate != null && o.workDate.length() >= 7) {
                String m = o.workDate.substring(0, 7);
                if (m.compareTo(currentMonth) < 0) pastMonths.add(m);
            }
        }
        for (CompletedProject p : projects) {
            if (p.completionDate != null && p.completionDate.length() >= 7) {
                String m = p.completionDate.substring(0, 7);
                if (m.compareTo(currentMonth) < 0) pastMonths.add(m);
            }
        }
        for (AttendanceLog a : attendanceLogs) {
            if (a.punchDate != null && a.punchDate.length() >= 7) {
                String m = a.punchDate.substring(0, 7);
                if (m.compareTo(currentMonth) < 0) pastMonths.add(m);
            }
        }
        Set<String> archived = new HashSet<>();
        if (existingArchives != null) {
            for (MonthlyArchive arch : existingArchives) {
                if (arch.monthKey != null) archived.add(arch.monthKey);
            }
        }
        for (String m : pastMonths) {
            if (!archived.contains(m)) {
                saveMonthlyArchive(m, overtimeLogs, projects, attendanceLogs,
                        savedByUid, savedByName, true, true, null);
            }
        }
    }

    public static void showDepartmentBreakdownAndArchiveDialog(
            @NonNull Context ctx,
            boolean isAr,
            @NonNull String sectionType,
            List<OvertimeLog> overtimeLogs,
            List<CompletedProject> projects,
            List<AttendanceLog> attendanceLogs,
            List<MonthlyArchive> archives,
            String mode, String day, String month, String year) {
        List<DeptRow> rows = buildDepartmentBreakdown(
                isAr, overtimeLogs, projects, attendanceLogs, mode, day, month, year);
        StringBuilder sb = new StringBuilder();
        sb.append(isAr ? "تفاصيل الأقسام للفترة المحددة:\n\n" : "Department Breakdown for Selected Period:\n\n");
        for (DeptRow r : rows) {
            sb.append("• ").append(r.label).append("\n");
            if ("overtime".equals(sectionType)) {
                sb.append(String.format(Locale.US,
                        isAr ? "   الأوفر تايم: %.1f س | الأساسية: %.1f س | السجلات: %d\n"
                                : "   Overtime: %.1f h | Regular: %.1f h | Entries: %d\n",
                        r.overtimeHours, r.regularHours, r.overtimeEntries));
            } else if ("projects".equals(sectionType)) {
                sb.append(String.format(Locale.US,
                        isAr ? "   المشاريع: %d (جاهز: %d | قيد العمل: %d)\n"
                                : "   Projects: %d (Ready: %d | In Progress: %d)\n",
                        r.projectsCount, r.completedProjects, r.inProgressProjects));
            } else {
                sb.append(String.format(Locale.US,
                        isAr ? "   البصمات: %d (دخول: %d | خروج: %d)\n"
                                : "   Punches: %d (In: %d | Out: %d)\n",
                        r.attendanceCount, r.checkInCount, r.checkOutCount));
            }
        }

        if (archives != null && !archives.isEmpty()) {
            sb.append("\n-------------------------\n");
            sb.append(isAr ? "أرشيف الأشهر المحفوظة:\n\n" : "Saved Monthly Archives:\n\n");
            int limit = Math.min(archives.size(), 12);
            for (int i = 0; i < limit; i++) {
                MonthlyArchive a = archives.get(i);
                sb.append(String.format(Locale.US,
                        isAr ? "• %s: أوفر تايم %.1f س | مشاريع %d | بصمات %d %s\n"
                                : "• %s: OT %.1f h | Projects %d | Punches %d %s\n",
                        a.monthKey,
                        a.totalOvertimeHours,
                        a.totalProjectsCount,
                        a.totalAttendanceCount,
                        a.overtimeResetApplied ? (isAr ? "(تم تصفير الأوفر تايم)" : "(OT Reset)") : ""));
            }
        }

        new AlertDialog.Builder(ctx)
                .setTitle(R.string.dept_breakdown_btn)
                .setMessage(sb.toString().trim())
                .setPositiveButton(android.R.string.ok, null)
                .show();
    }

    public static void exportSheetReport(
            @NonNull Context ctx,
            boolean isAr,
            @NonNull String format, // "xls" or "csv"
            @NonNull String reportName,
            @NonNull List<String[]> headersAndRows,
            @Nullable List<String[]> deptBreakdownRows) {
        try {
            File dir = new File(ctx.getCacheDir(), "exports");
            if (!dir.exists()) dir.mkdirs();
            String ext = "csv".equals(format) ? ".csv" : ".xls";
            File outFile = new File(dir, reportName + ext);

            try (OutputStreamWriter writer = new OutputStreamWriter(
                    new FileOutputStream(outFile), StandardCharsets.UTF_8)) {
                if ("csv".equals(format)) {
                    writer.write('\ufeff'); // UTF-8 BOM for Excel Arabic compatibility
                    for (String[] row : headersAndRows) {
                        writer.write(joinCsvRow(row));
                        writer.write("\r\n");
                    }
                } else {
                    writer.write(buildSpreadsheetMlXml(isAr, headersAndRows, deptBreakdownRows));
                }
            }

            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType("csv".equals(format) ? "text/csv" : "application/vnd.ms-excel");
            share.putExtra(Intent.EXTRA_STREAM, uri);
            share.putExtra(Intent.EXTRA_SUBJECT, reportName);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            ctx.startActivity(Intent.createChooser(share,
                    isAr ? "مشاركة / حفظ ملف التقرير" : "Share / Save Report File"));
        } catch (Exception e) {
            Toast.makeText(ctx, e.getLocalizedMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private static String joinCsvRow(String[] cols) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < cols.length; i++) {
            if (i > 0) sb.append(',');
            String cell = cols[i] != null ? cols[i] : "";
            String escaped = cell.replace("\"", "\"\"");
            sb.append('"').append(escaped).append('"');
        }
        return sb.toString();
    }

    private static String escapeXml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&apos;");
    }

    private static String buildSpreadsheetMlXml(
            boolean isAr,
            List<String[]> mainRows,
            @Nullable List<String[]> deptRows) {
        StringBuilder xml = new StringBuilder();
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        xml.append("<?mso-application progid=\"Excel.Sheet\"?>\n");
        xml.append("<Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\"\n");
        xml.append(" xmlns:ss=\"urn:schemas-microsoft-com:office:spreadsheet\">\n");
        appendWorksheet(xml, isAr ? "التفاصيل" : "Details", mainRows);
        if (deptRows != null && !deptRows.isEmpty()) {
            appendWorksheet(xml, isAr ? "ملخص الأقسام" : "Departments", deptRows);
        }
        xml.append("</Workbook>");
        return xml.toString();
    }

    private static void appendWorksheet(StringBuilder xml, String sheetName, List<String[]> rows) {
        xml.append("<Worksheet ss:Name=\"").append(escapeXml(sheetName)).append("\"><Table>\n");
        for (String[] row : rows) {
            xml.append("<Row>");
            for (String cell : row) {
                xml.append("<Cell><Data ss:Type=\"String\">")
                        .append(escapeXml(cell != null ? cell : ""))
                        .append("</Data></Cell>");
            }
            xml.append("</Row>\n");
        }
        xml.append("</Table></Worksheet>\n");
    }
}
