package com.ali.hvacdajeej.activities;

import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.adapters.OvertimeAdapter;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.AttendanceLog;
import com.ali.hvacdajeej.models.CompletedProject;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.Employee;
import com.ali.hvacdajeej.models.MonthlyArchive;
import com.ali.hvacdajeej.models.OvertimeLog;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.NotificationPrefsHelper;
import com.ali.hvacdajeej.utils.ReportAndArchiveHelper;
import com.ali.hvacdajeej.utils.SessionHelper;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class OvertimeActivity extends AppCompatActivity {

    private LinearLayout cardOvertimeForm, cardPeriodLedger, layoutActiveMonthOt;
    private Spinner spinnerEmployee, spinnerShiftType, spinnerPeriodMode, spinnerLedgerDeptFilter;
    private Button btnOvertimeBack, btnPickWorkDate, btnSaveOvertime;
    private Button btnPickLedgerPeriod, btnViewBreakdownArchives, btnSaveMonthArchive, btnResetMonthlyOt, btnExportExcel, btnExportCsv;
    private EditText etRegularHours, etOvertimeHours, etOvertimeNotes, etLedgerSearch;
    private TextView tvOvertimeAdminNotice, tvLedgerMonthSummary, tvLedgerYearSummary, tvActiveMonthOtValue;
    private RecyclerView rvOvertimeLogs;

    private UserProfile currentProfile;
    private OvertimeAdapter adapter;
    private final List<Employee> employees = new ArrayList<>();
    private final List<OvertimeLog> allOvertimeLogs = new ArrayList<>();
    private final List<OvertimeLog> filteredOvertimeLogs = new ArrayList<>();
    private final List<CompletedProject> allProjects = new ArrayList<>();
    private final List<AttendanceLog> allAttendance = new ArrayList<>();
    private final List<MonthlyArchive> allArchives = new ArrayList<>();

    private final String[] shiftCodes = {"regular", "night", "holiday"};
    private final String[] periodModes = {
            ReportAndArchiveHelper.PERIOD_MONTH,
            ReportAndArchiveHelper.PERIOD_DAY,
            ReportAndArchiveHelper.PERIOD_YEAR,
            ReportAndArchiveHelper.PERIOD_ALL
    };

    private String selectedDate;
    private String selectedLedgerMode = ReportAndArchiveHelper.PERIOD_MONTH;
    private String selectedLedgerDay = ReportAndArchiveHelper.getTodayDateStr();
    private String selectedLedgerMonth = ReportAndArchiveHelper.getCurrentMonthKey();
    private String selectedLedgerYear = ReportAndArchiveHelper.getCurrentYearKey();
    private String selectedLedgerDept = "all";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_overtime);

        btnOvertimeBack = findViewById(R.id.btnOvertimeBack);
        cardOvertimeForm = findViewById(R.id.cardOvertimeForm);
        spinnerEmployee = findViewById(R.id.spinnerOvertimeEmployee);
        spinnerShiftType = findViewById(R.id.spinnerShiftType);
        btnPickWorkDate = findViewById(R.id.btnPickWorkDate);
        btnSaveOvertime = findViewById(R.id.btnSaveOvertime);
        etRegularHours = findViewById(R.id.etRegularHours);
        etOvertimeHours = findViewById(R.id.etOvertimeHours);
        etOvertimeNotes = findViewById(R.id.etOvertimeNotes);
        tvOvertimeAdminNotice = findViewById(R.id.tvOvertimeAdminNotice);
        rvOvertimeLogs = findViewById(R.id.rvOvertimeLogs);
        rvOvertimeLogs.setLayoutManager(new LinearLayoutManager(this));

        cardPeriodLedger = findViewById(R.id.cardPeriodLedger);
        layoutActiveMonthOt = findViewById(R.id.layoutActiveMonthOt);
        tvLedgerMonthSummary = findViewById(R.id.tvLedgerMonthSummary);
        tvLedgerYearSummary = findViewById(R.id.tvLedgerYearSummary);
        tvActiveMonthOtValue = findViewById(R.id.tvActiveMonthOtValue);
        spinnerPeriodMode = findViewById(R.id.spinnerPeriodMode);
        btnPickLedgerPeriod = findViewById(R.id.btnPickLedgerPeriod);
        spinnerLedgerDeptFilter = findViewById(R.id.spinnerLedgerDeptFilter);
        etLedgerSearch = findViewById(R.id.etLedgerSearch);
        btnViewBreakdownArchives = findViewById(R.id.btnViewBreakdownArchives);
        btnSaveMonthArchive = findViewById(R.id.btnSaveMonthArchive);
        btnResetMonthlyOt = findViewById(R.id.btnResetMonthlyOt);
        btnExportExcel = findViewById(R.id.btnExportExcel);
        btnExportCsv = findViewById(R.id.btnExportCsv);

        btnOvertimeBack.setOnClickListener(v -> finish());
        selectedDate = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().getTime());
        btnPickWorkDate.setText(selectedDate);
        btnPickWorkDate.setOnClickListener(v -> showDatePicker());
        btnSaveOvertime.setOnClickListener(v -> saveOvertimeLog());

        setupShiftSpinner();
        setupLedgerControls();

        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                boolean canManageLogs = profile.canViewAllDepartments();
                cardOvertimeForm.setVisibility(profile.canWriteDepartmentData() ? View.VISIBLE : View.GONE);
                rvOvertimeLogs.setVisibility(canManageLogs ? View.VISIBLE : View.GONE);
                cardPeriodLedger.setVisibility(canManageLogs ? View.VISIBLE : View.GONE);
                tvOvertimeAdminNotice.setVisibility(canManageLogs ? View.GONE : View.VISIBLE);

                adapter = new OvertimeAdapter(LocalePrefs.isArabic(OvertimeActivity.this),
                        canManageLogs,
                        new OvertimeAdapter.Listener() {
                            @Override
                            public void onEdit(OvertimeLog log) {
                                showEditOvertimeDialog(log);
                            }

                            @Override
                            public void onDelete(OvertimeLog log) {
                                FirebaseManager.overtimeLogsRef().document(log.id).delete()
                                        .addOnSuccessListener(unused -> loadOvertimeLogs())
                                        .addOnFailureListener(e -> Toast.makeText(OvertimeActivity.this,
                                                e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
                            }
                        });
                rvOvertimeLogs.setAdapter(adapter);
                loadEmployees();
                if (canManageLogs) {
                    layoutActiveMonthOt.setVisibility(View.VISIBLE);
                    btnSaveMonthArchive.setVisibility(View.VISIBLE);
                    btnResetMonthlyOt.setVisibility(View.VISIBLE);
                    setupLedgerDeptSpinner(true);
                    loadOvertimeLogs();
                }
            }

            @Override
            public void onMissingOrError(@NonNull String reason) {
                finish();
            }
        });
    }

    private void setupLedgerControls() {
        String[] modeLabels = new String[]{
                getString(R.string.period_month),
                getString(R.string.period_day),
                getString(R.string.period_year),
                getString(R.string.period_all)
        };
        ArrayAdapter<String> modeAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, modeLabels);
        modeAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerPeriodMode.setAdapter(modeAdapter);
        spinnerPeriodMode.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                selectedLedgerMode = periodModes[pos];
                updatePeriodButtonLabel();
                applyLedgerFilter();
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
        updatePeriodButtonLabel();

        btnPickLedgerPeriod.setOnClickListener(v -> showLedgerDatePicker());
        etLedgerSearch.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { applyLedgerFilter(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        btnViewBreakdownArchives.setOnClickListener(v ->
                ReportAndArchiveHelper.showDepartmentBreakdownAndArchiveDialog(
                        this,
                        LocalePrefs.isArabic(this),
                        "overtime",
                        allOvertimeLogs,
                        allProjects,
                        allAttendance,
                        allArchives,
                        selectedLedgerMode,
                        selectedLedgerDay,
                        selectedLedgerMonth,
                        selectedLedgerYear
                ));

        btnSaveMonthArchive.setOnClickListener(v -> confirmAndSaveMonth(false));
        btnResetMonthlyOt.setOnClickListener(v -> confirmAndSaveMonth(true));
        btnExportExcel.setOnClickListener(v -> exportOvertimeSheet("xls"));
        btnExportCsv.setOnClickListener(v -> exportOvertimeSheet("csv"));
    }

    private void setupLedgerDeptSpinner(boolean showAll) {
        if (!showAll) {
            spinnerLedgerDeptFilter.setVisibility(View.GONE);
            return;
        }
        boolean isAr = LocalePrefs.isArabic(this);
        spinnerLedgerDeptFilter.setVisibility(View.VISIBLE);
        List<String> labels = new ArrayList<>();
        labels.add(getString(R.string.all_departments));
        for (Department d : Department.values()) {
            labels.add(d.getLabel(isAr));
        }
        ArrayAdapter<String> sp = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        sp.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerLedgerDeptFilter.setAdapter(sp);
        spinnerLedgerDeptFilter.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                selectedLedgerDept = pos == 0 ? "all" : Department.values()[pos - 1].id;
                applyLedgerFilter();
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
    }

    private void updatePeriodButtonLabel() {
        if (ReportAndArchiveHelper.PERIOD_DAY.equals(selectedLedgerMode)) {
            btnPickLedgerPeriod.setText(selectedLedgerDay);
        } else if (ReportAndArchiveHelper.PERIOD_MONTH.equals(selectedLedgerMode)) {
            btnPickLedgerPeriod.setText(selectedLedgerMonth);
        } else if (ReportAndArchiveHelper.PERIOD_YEAR.equals(selectedLedgerMode)) {
            btnPickLedgerPeriod.setText(selectedLedgerYear);
        } else {
            btnPickLedgerPeriod.setText(getString(R.string.period_all));
        }
    }

    private void showLedgerDatePicker() {
        Calendar cal = Calendar.getInstance();
        new DatePickerDialog(this, (view, year, month, day) -> {
            selectedLedgerDay = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, day);
            selectedLedgerMonth = String.format(Locale.US, "%04d-%02d", year, month + 1);
            selectedLedgerYear = String.format(Locale.US, "%04d", year);
            updatePeriodButtonLabel();
            applyLedgerFilter();
        }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show();
    }

    private void confirmAndSaveMonth(boolean resetOvertime) {
        if (currentProfile == null || !currentProfile.canViewAllDepartments()) return;
        boolean isAr = LocalePrefs.isArabic(this);
        String msg = resetOvertime
                ? (isAr ? "سيتم حفظ إجمالي شهر " + selectedLedgerMonth + " في الأرشيف وتصفير عداد الأوفر تايم الشهري للبداية الجديدة."
                : "Save full totals for " + selectedLedgerMonth + " to archive and reset active monthly overtime counter to 0.0 hrs?")
                : (isAr ? "حفظ إجمالي شهر " + selectedLedgerMonth + " في الأرشيف الشهري؟"
                : "Save full monthly summary for " + selectedLedgerMonth + "?");

        new AlertDialog.Builder(this)
                .setTitle(resetOvertime ? R.string.reset_overtime_btn : R.string.save_month_btn)
                .setMessage(msg)
                .setPositiveButton(android.R.string.ok, (d, w) -> {
                    String uid = FirebaseManager.getAuth().getCurrentUser() != null
                            ? FirebaseManager.getAuth().getCurrentUser().getUid() : currentProfile.uid;
                    String uname = currentProfile.fullName != null ? currentProfile.fullName : "Admin";
                    ReportAndArchiveHelper.saveMonthlyArchive(
                            selectedLedgerMonth,
                            allOvertimeLogs,
                            allProjects,
                            allAttendance,
                            uid,
                            uname,
                            resetOvertime,
                            false,
                            (success, err) -> {
                                if (success) {
                                    Toast.makeText(this,
                                            isAr ? "تم حفظ الشهر بنجاح" : "Month archived successfully",
                                            Toast.LENGTH_SHORT).show();
                                    loadOvertimeLogs();
                                } else {
                                    Toast.makeText(this, err, Toast.LENGTH_LONG).show();
                                }
                            });
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void exportOvertimeSheet(String format) {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String[]> rows = new ArrayList<>();
        rows.add(isAr
                ? new String[]{"التاريخ", "رقم الموظف", "اسم الموظف", "القسم", "الساعات الأساسية", "ساعات الأوفر تايم", "الوردية", "ملاحظات"}
                : new String[]{"Date", "Emp #", "Employee Name", "Department", "Regular Hrs", "Overtime Hrs", "Shift", "Notes"});

        for (OvertimeLog o : filteredOvertimeLogs) {
            rows.add(new String[]{
                    o.workDate,
                    o.employeeNumber,
                    o.employeeName,
                    Department.fromId(o.department).getLabel(isAr),
                    String.format(Locale.US, "%.1f", o.regularHours),
                    String.format(Locale.US, "%.1f", o.overtimeHours),
                    o.shiftType,
                    o.notes != null ? o.notes : ""
            });
        }

        List<String[]> deptRows = new ArrayList<>();
        deptRows.add(isAr
                ? new String[]{"القسم", "ساعات الأوفر تايم", "الساعات الأساسية", "عدد السجلات"}
                : new String[]{"Department", "Overtime Hrs", "Regular Hrs", "Entries"});
        for (ReportAndArchiveHelper.DeptRow r : ReportAndArchiveHelper.buildDepartmentBreakdown(
                isAr, allOvertimeLogs, allProjects, allAttendance,
                selectedLedgerMode, selectedLedgerDay, selectedLedgerMonth, selectedLedgerYear)) {
            deptRows.add(new String[]{
                    r.label,
                    String.format(Locale.US, "%.1f", r.overtimeHours),
                    String.format(Locale.US, "%.1f", r.regularHours),
                    String.valueOf(r.overtimeEntries)
            });
        }

        ReportAndArchiveHelper.exportSheetReport(
                this,
                isAr,
                format,
                "hvac_dajeej_overtime_" + selectedLedgerMonth,
                rows,
                deptRows);
    }

    private void showEditOvertimeDialog(OvertimeLog log) {
        if (currentProfile == null || !currentProfile.canViewAllDepartments()) return;
        boolean isAr = LocalePrefs.isArabic(this);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (18 * getResources().getDisplayMetrics().density);
        container.setPadding(pad, pad / 2, pad, 0);

        EditText etDate = new EditText(this);
        etDate.setHint(R.string.work_date_label);
        etDate.setText(log.workDate);
        container.addView(etDate);

        EditText etReg = new EditText(this);
        etReg.setHint(R.string.regular_hours_hint);
        etReg.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        etReg.setText(String.valueOf(log.regularHours));
        container.addView(etReg);

        EditText etOt = new EditText(this);
        etOt.setHint(R.string.overtime_hours_hint);
        etOt.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        etOt.setText(String.valueOf(log.overtimeHours));
        container.addView(etOt);

        Spinner spShift = new Spinner(this);
        String[] shiftLabels = isAr
                ? new String[]{"دوام عادي", "دوام ليلي", "عطلة رسمية"}
                : new String[]{"Regular Shift", "Night Shift", "Holiday Shift"};
        ArrayAdapter<String> shiftAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, shiftLabels);
        shiftAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spShift.setAdapter(shiftAdapter);
        for (int i = 0; i < shiftCodes.length; i++) {
            if (shiftCodes[i].equals(log.shiftType)) {
                spShift.setSelection(i);
                break;
            }
        }
        container.addView(spShift);

        EditText etNotes = new EditText(this);
        etNotes.setHint(R.string.notes_hint);
        etNotes.setText(log.notes != null ? log.notes : "");
        container.addView(etNotes);

        new AlertDialog.Builder(this)
                .setTitle(R.string.edit_overtime_title)
                .setView(container)
                .setPositiveButton(R.string.save_changes, (dialog, which) -> {
                    String workDate = etDate.getText().toString().trim();
                    double regHours;
                    double otHours;
                    try {
                        regHours = Double.parseDouble(etReg.getText().toString().trim());
                        otHours = Double.parseDouble(etOt.getText().toString().trim());
                    } catch (NumberFormatException ex) {
                        Toast.makeText(this, isAr ? "أدخل أرقام ساعات صحيحة" : "Enter valid hour numbers", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    if (!workDate.matches("^\\d{4}-\\d{2}-\\d{2}$") || regHours < 0 || otHours <= 0) {
                        Toast.makeText(this,
                                isAr ? "تحقق من التاريخ (YYYY-MM-DD) وساعات الأوفر تايم (> 0)" : "Check date (YYYY-MM-DD) and overtime hours (> 0)",
                                Toast.LENGTH_LONG).show();
                        return;
                    }

                    Map<String, Object> updates = new HashMap<>();
                    updates.put("workDate", workDate);
                    updates.put("regularHours", regHours);
                    updates.put("overtimeHours", otHours);
                    updates.put("shiftType", shiftCodes[spShift.getSelectedItemPosition()]);
                    updates.put("notes", etNotes.getText().toString().trim());

                    FirebaseManager.overtimeLogsRef().document(log.id).update(updates)
                            .addOnSuccessListener(unused -> {
                                loadOvertimeLogs();
                                Toast.makeText(this, isAr ? "تم تحديث السجل" : "Overtime updated", Toast.LENGTH_SHORT).show();
                            })
                            .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void setupShiftSpinner() {
        boolean isAr = LocalePrefs.isArabic(this);
        String[] labels = isAr
                ? new String[]{"دوام عادي", "دوام ليلي", "عطلة رسمية"}
                : new String[]{"Regular Shift", "Night Shift", "Holiday Shift"};
        ArrayAdapter<String> sp = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        sp.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerShiftType.setAdapter(sp);
    }

    private void showDatePicker() {
        Calendar cal = Calendar.getInstance();
        new DatePickerDialog(this, (view, year, month, day) -> {
            selectedDate = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, day);
            btnPickWorkDate.setText(selectedDate);
        }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show();
    }

    private void loadEmployees() {
        (currentProfile.canViewAllDepartments()
                ? FirebaseManager.employeesRef().get()
                : FirebaseManager.employeesRef().whereEqualTo("department", currentProfile.department).get())
                .addOnSuccessListener(snap -> {
                    employees.clear();
                    List<String> labels = new ArrayList<>();
                    for (DocumentSnapshot d : snap.getDocuments()) {
                        Employee emp = new Employee();
                        emp.id = d.getId();
                        emp.employeeNumber = d.getString("employeeNumber");
                        emp.name = d.getString("name");
                        emp.department = d.getString("department");
                        employees.add(emp);
                        labels.add(emp.name + " (#" + emp.employeeNumber + ")");
                    }
                    ArrayAdapter<String> empAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
                    empAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
                    spinnerEmployee.setAdapter(empAdapter);
                });
    }

    private void loadOvertimeLogs() {
        FirebaseManager.overtimeLogsRef().get().addOnSuccessListener(snap -> {
            allOvertimeLogs.clear();
            allOvertimeLogs.addAll(ReportAndArchiveHelper.parseOvertimeDocs(snap.getDocuments()));
            applyLedgerFilter();
        });
        FirebaseManager.completedProjectsRef().get().addOnSuccessListener(snap -> {
            allProjects.clear();
            allProjects.addAll(ReportAndArchiveHelper.parseProjectDocs(snap.getDocuments()));
        });
        FirebaseManager.attendanceLogsRef().get().addOnSuccessListener(snap -> {
            allAttendance.clear();
            allAttendance.addAll(ReportAndArchiveHelper.parseAttendanceDocs(snap.getDocuments()));
        });
        FirebaseManager.monthlyArchivesRef().get().addOnSuccessListener(snap -> {
            allArchives.clear();
            allArchives.addAll(ReportAndArchiveHelper.parseArchiveDocs(snap.getDocuments()));
            applyLedgerFilter();
        });
    }

    private void applyLedgerFilter() {
        if (adapter == null) return;
        boolean isAr = LocalePrefs.isArabic(this);
        String q = etLedgerSearch.getText().toString().trim().toLowerCase();

        double monthSum = 0.0;
        double yearSum = 0.0;
        filteredOvertimeLogs.clear();

        for (OvertimeLog log : allOvertimeLogs) {
            if (!"all".equals(selectedLedgerDept) && !selectedLedgerDept.equals(log.department)) {
                continue;
            }
            if (log.workDate != null && log.workDate.startsWith(selectedLedgerMonth)) {
                monthSum += log.overtimeHours;
            }
            if (log.workDate != null && log.workDate.startsWith(selectedLedgerYear)) {
                yearSum += log.overtimeHours;
            }
            if (!ReportAndArchiveHelper.matchesPeriod(
                    log.workDate, selectedLedgerMode, selectedLedgerDay, selectedLedgerMonth, selectedLedgerYear)) {
                continue;
            }
            if (!q.isEmpty()) {
                String name = log.employeeName != null ? log.employeeName.toLowerCase() : "";
                String num = log.employeeNumber != null ? log.employeeNumber.toLowerCase() : "";
                String dept = Department.fromId(log.department).getLabel(isAr).toLowerCase();
                String date = log.workDate != null ? log.workDate.toLowerCase() : "";
                String notes = log.notes != null ? log.notes.toLowerCase() : "";
                if (!name.contains(q) && !num.contains(q) && !dept.contains(q) && !date.contains(q) && !notes.contains(q)) {
                    continue;
                }
            }
            filteredOvertimeLogs.add(log);
        }

        tvLedgerMonthSummary.setText(String.format(Locale.US, isAr ? "%.1f ساعة" : "%.1f hrs", monthSum));
        tvLedgerYearSummary.setText(String.format(Locale.US, isAr ? "%.1f ساعة" : "%.1f hrs", yearSum));

        ReportAndArchiveHelper.ActiveMonthOvertime active =
                ReportAndArchiveHelper.computeActiveMonthOvertime(allOvertimeLogs, allArchives);
        tvActiveMonthOtValue.setText(String.format(Locale.US,
                isAr ? "%.1f ساعة (%d سجل)" : "%.1f hrs (%d logs)",
                active.activeHours, active.activeEntries));

        adapter.submitList(new ArrayList<>(filteredOvertimeLogs));
    }

    private void saveOvertimeLog() {
        if (employees.isEmpty() || FirebaseManager.getAuth().getCurrentUser() == null) return;
        boolean isAr = LocalePrefs.isArabic(this);

        double regularHours = 0.0;
        double overtimeHours;
        try {
            String regStr = etRegularHours.getText().toString().trim();
            if (!regStr.isEmpty()) regularHours = Double.parseDouble(regStr);
            overtimeHours = Double.parseDouble(etOvertimeHours.getText().toString().trim());
        } catch (NumberFormatException e) {
            Toast.makeText(this, isAr ? "أدخل ساعات أوفر تايم صحيحة أكبر من 0" : "Enter valid overtime hours > 0", Toast.LENGTH_SHORT).show();
            return;
        }

        if (regularHours < 0 || overtimeHours <= 0) {
            Toast.makeText(this, isAr ? "ساعات الأوفر تايم يجب أن تكون أكبر من 0" : "Overtime hours must be > 0", Toast.LENGTH_SHORT).show();
            return;
        }

        Employee emp = employees.get(spinnerEmployee.getSelectedItemPosition());
        String shift = shiftCodes[spinnerShiftType.getSelectedItemPosition()];
        String notes = etOvertimeNotes.getText().toString().trim();

        Map<String, Object> doc = new HashMap<>();
        doc.put("employeeId", emp.id);
        doc.put("employeeNumber", emp.employeeNumber);
        doc.put("employeeName", emp.name);
        doc.put("department", emp.department);
        doc.put("workDate", selectedDate);
        doc.put("regularHours", regularHours);
        doc.put("overtimeHours", overtimeHours);
        doc.put("shiftType", shift);
        doc.put("notes", notes);
        doc.put("loggedByUid", FirebaseManager.getAuth().getCurrentUser().getUid());
        doc.put("createdAt", FieldValue.serverTimestamp());

        FirebaseManager.overtimeLogsRef().add(doc)
                .addOnSuccessListener(ref -> {
                    String actorUid = FirebaseManager.getAuth().getCurrentUser().getUid();
                    String actorName = currentProfile != null && currentProfile.fullName != null ? currentProfile.fullName : "HVAC";
                    NotificationPrefsHelper.sendActivityAlert(
                            "overtime_logged",
                            emp.department,
                            "تسجيل أوفر تايم جديد",
                            "Overtime Entry Recorded",
                            emp.name + " (#" + emp.employeeNumber + ") • " + String.format(Locale.US, "%.1f", overtimeHours) + " ساعة (" + selectedDate + ")",
                            emp.name + " (#" + emp.employeeNumber + ") • " + String.format(Locale.US, "%.1f", overtimeHours) + "h (" + selectedDate + ")",
                            actorUid,
                            actorName,
                            "overtime",
                            ref.getId()
                    );
                    etOvertimeHours.setText("");
                    etOvertimeNotes.setText("");
                    if (currentProfile != null && currentProfile.canViewAllDepartments()) {
                        loadOvertimeLogs();
                    }
                    Toast.makeText(this, isAr ? "تم تسجيل الأوفر تايم" : "Overtime recorded", Toast.LENGTH_SHORT).show();
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
    }
}
