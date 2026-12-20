package com.ali.hvacdajeej.activities;

import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.adapters.AttendanceAdapter;
import com.ali.hvacdajeej.adapters.OvertimeAdapter;
import com.ali.hvacdajeej.adapters.ProjectAdapter;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.AttendanceLog;
import com.ali.hvacdajeej.models.CompletedProject;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.OvertimeLog;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.NotificationPrefsHelper;
import com.ali.hvacdajeej.utils.SessionHelper;
import com.google.firebase.firestore.DocumentSnapshot;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class EmployeeCategoryDetailActivity extends AppCompatActivity {

    public static final String EXTRA_EMPLOYEE_ID = "employeeId";
    public static final String EXTRA_EMPLOYEE_NUMBER = "employeeNumber";
    public static final String EXTRA_EMPLOYEE_NAME = "employeeName";
    public static final String EXTRA_DEPARTMENT = "department";
    public static final String EXTRA_CATEGORY = "category";

    private TextView tvDetailEmpName, tvDetailEmpMeta, tvDetailCount, tvDetailEmpty;
    private Button btnDetailBack, btnTabProjects, btnTabOvertime, btnTabAttendance, btnDetailClearFilter;
    private EditText etDetailSearch, etDetailDateFilter;
    private RecyclerView rvDetailRecords;

    private String empId, empNumber, empName, empDept;
    private String activeCategory = "projects";
    private UserProfile currentProfile;

    private ProjectAdapter projectAdapter;
    private OvertimeAdapter overtimeAdapter;
    private AttendanceAdapter attendanceAdapter;

    private final List<CompletedProject> empProjects = new ArrayList<>();
    private final List<OvertimeLog> empOvertime = new ArrayList<>();
    private final List<AttendanceLog> empAttendance = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_employee_category_detail);

        empId = getIntent().getStringExtra(EXTRA_EMPLOYEE_ID);
        empNumber = getIntent().getStringExtra(EXTRA_EMPLOYEE_NUMBER);
        empName = getIntent().getStringExtra(EXTRA_EMPLOYEE_NAME);
        empDept = getIntent().getStringExtra(EXTRA_DEPARTMENT);
        String cat = getIntent().getStringExtra(EXTRA_CATEGORY);
        if (cat != null && !cat.isEmpty()) activeCategory = cat;

        bindViews();
        renderHeader();
        setupListeners();

        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                boolean canViewWork = profile.canViewAllDepartments();
                btnTabOvertime.setVisibility(canViewWork ? View.VISIBLE : View.GONE);
                btnTabAttendance.setVisibility(canViewWork ? View.VISIBLE : View.GONE);
                if (!canViewWork) {
                    activeCategory = "projects";
                }
                initAdapters(canViewWork);
                updateTabStyles();
                loadRecords();
            }

            @Override
            public void onMissingOrError(@NonNull String reason) {
                finish();
            }
        });
    }

    private void bindViews() {
        tvDetailEmpName = findViewById(R.id.tvDetailEmpName);
        tvDetailEmpMeta = findViewById(R.id.tvDetailEmpMeta);
        tvDetailCount = findViewById(R.id.tvDetailCount);
        tvDetailEmpty = findViewById(R.id.tvDetailEmpty);
        btnDetailBack = findViewById(R.id.btnDetailBack);
        btnTabProjects = findViewById(R.id.btnTabDetailProjects);
        btnTabOvertime = findViewById(R.id.btnTabDetailOvertime);
        btnTabAttendance = findViewById(R.id.btnTabDetailAttendance);
        btnDetailClearFilter = findViewById(R.id.btnDetailClearFilter);
        etDetailSearch = findViewById(R.id.etDetailSearch);
        etDetailDateFilter = findViewById(R.id.etDetailDateFilter);
        rvDetailRecords = findViewById(R.id.rvDetailRecords);
        rvDetailRecords.setLayoutManager(new LinearLayoutManager(this));
    }

    private void renderHeader() {
        boolean isAr = LocalePrefs.isArabic(this);
        tvDetailEmpName.setText((empName != null ? empName : "") + " (#" + (empNumber != null ? empNumber : "") + ")");
        tvDetailEmpMeta.setText(Department.fromId(empDept).getLabel(isAr));
    }

    private void setupListeners() {
        btnDetailBack.setOnClickListener(v -> finish());

        btnTabProjects.setOnClickListener(v -> switchCategory("projects"));
        btnTabOvertime.setOnClickListener(v -> switchCategory("overtime"));
        btnTabAttendance.setOnClickListener(v -> switchCategory("attendance"));

        TextWatcher watcher = new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { applyFilterAndBind(); }
            @Override public void afterTextChanged(Editable s) {}
        };
        etDetailSearch.addTextChangedListener(watcher);
        etDetailDateFilter.addTextChangedListener(watcher);

        btnDetailClearFilter.setOnClickListener(v -> {
            etDetailSearch.setText("");
            etDetailDateFilter.setText("");
            applyFilterAndBind();
        });
    }

    private void switchCategory(String category) {
        if (currentProfile != null && !currentProfile.canViewAllDepartments() && !"projects".equals(category)) {
            return;
        }
        activeCategory = category;
        updateTabStyles();
        applyFilterAndBind();
    }

    private void updateTabStyles() {
        styleTabButton(btnTabProjects, "projects".equals(activeCategory));
        styleTabButton(btnTabOvertime, "overtime".equals(activeCategory));
        styleTabButton(btnTabAttendance, "attendance".equals(activeCategory));
    }

    private void styleTabButton(Button btn, boolean selected) {
        if (selected) {
            btn.setBackgroundColor(ContextCompat.getColor(this, R.color.brand_primary));
            btn.setTextColor(ContextCompat.getColor(this, android.R.color.white));
        } else {
            btn.setBackgroundColor(ContextCompat.getColor(this, android.R.color.transparent));
            btn.setTextColor(ContextCompat.getColor(this, R.color.brand_primary));
        }
    }

    private void initAdapters(boolean canManage) {
        boolean isAr = LocalePrefs.isArabic(this);
        boolean canMarkReady = currentProfile != null && (currentProfile.canWriteDepartmentData() || currentProfile.canViewAllDepartments());

        projectAdapter = new ProjectAdapter(isAr, canManage, canMarkReady, new ProjectAdapter.Listener() {
            @Override
            public void onViewDetails(CompletedProject project) {
                showProjectDetailsDialog(project);
            }

            @Override
            public void onOpenMaps(CompletedProject project) {
                if (project.latitude == null || project.longitude == null) return;
                String label = project.locationArea != null ? project.locationArea : project.contractName;
                String uri = String.format(Locale.US, "geo:%f,%f?q=%f,%f(%s)",
                        project.latitude, project.longitude, project.latitude, project.longitude, label);
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
            }

            @Override
            public void onMarkReady(CompletedProject project) {
                if (!project.isInProgress() || FirebaseManager.getAuth().getCurrentUser() == null) return;
                FirebaseManager.completedProjectsRef().document(project.id)
                        .update("projectStatus", "completed")
                        .addOnSuccessListener(unused -> {
                            String actorUid = FirebaseManager.getAuth().getCurrentUser().getUid();
                            String actorName = currentProfile != null && currentProfile.fullName != null ? currentProfile.fullName : "HVAC";
                            NotificationPrefsHelper.sendActivityAlert(
                                    "project_completed",
                                    project.department,
                                    "اكتمل المشروع وتحوّل إلى جاهز",
                                    "Project Marked Ready",
                                    project.contractName + " (#" + project.contractNumber + ")",
                                    project.contractName + " (#" + project.contractNumber + ")",
                                    actorUid,
                                    actorName,
                                    "projects",
                                    project.id
                            );
                            loadRecords();
                            Toast.makeText(EmployeeCategoryDetailActivity.this,
                                    R.string.project_marked_ready_toast, Toast.LENGTH_SHORT).show();
                        })
                        .addOnFailureListener(e -> Toast.makeText(EmployeeCategoryDetailActivity.this,
                                e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
            }

            @Override
            public void onEdit(CompletedProject project) {
                startActivity(new Intent(EmployeeCategoryDetailActivity.this, ProjectsActivity.class));
            }

            @Override
            public void onDelete(CompletedProject project) {
                FirebaseManager.completedProjectsRef().document(project.id).delete()
                        .addOnSuccessListener(unused -> loadRecords())
                        .addOnFailureListener(e -> Toast.makeText(EmployeeCategoryDetailActivity.this, e.getLocalizedMessage(), Toast.LENGTH_SHORT).show());
            }
        });

        overtimeAdapter = new OvertimeAdapter(isAr, canManage, new OvertimeAdapter.Listener() {
            @Override
            public void onEdit(OvertimeLog log) {
                startActivity(new Intent(EmployeeCategoryDetailActivity.this, OvertimeActivity.class));
            }

            @Override
            public void onDelete(OvertimeLog log) {
                FirebaseManager.overtimeLogsRef().document(log.id).delete()
                        .addOnSuccessListener(unused -> loadRecords())
                        .addOnFailureListener(e -> Toast.makeText(EmployeeCategoryDetailActivity.this, e.getLocalizedMessage(), Toast.LENGTH_SHORT).show());
            }
        });

        attendanceAdapter = new AttendanceAdapter(isAr, canManage, new AttendanceAdapter.Listener() {
            @Override
            public void onOpenMaps(AttendanceLog log) {
                String uri = String.format(Locale.US, "geo:%f,%f?q=%f,%f(%s)",
                        log.latitude, log.longitude, log.latitude, log.longitude, log.areaEn);
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
            }

            @Override
            public void onDelete(AttendanceLog log) {
                FirebaseManager.attendanceLogsRef().document(log.id).delete()
                        .addOnSuccessListener(unused -> loadRecords())
                        .addOnFailureListener(e -> Toast.makeText(EmployeeCategoryDetailActivity.this, e.getLocalizedMessage(), Toast.LENGTH_SHORT).show());
            }
        });
    }

    @SuppressWarnings("unchecked")
    private void loadRecords() {
        boolean allDepts = currentProfile.canViewAllDepartments();
        (allDepts ? FirebaseManager.completedProjectsRef().get()
                : FirebaseManager.completedProjectsRef().whereEqualTo("department", currentProfile.department).get())
                .addOnSuccessListener(snap -> {
                    empProjects.clear();
                    for (DocumentSnapshot d : snap.getDocuments()) {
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
                        if (!belongsToEmployee(p)) continue;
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
                        p.notes = d.getString("notes");
                        empProjects.add(p);
                    }
                    Collections.sort(empProjects, (a, b) -> String.valueOf(b.completionDate).compareTo(String.valueOf(a.completionDate)));
                    applyFilterAndBind();
                });

        if (allDepts && empId != null) {
            FirebaseManager.overtimeLogsRef().whereEqualTo("employeeId", empId).get()
                    .addOnSuccessListener(snap -> {
                        empOvertime.clear();
                        for (DocumentSnapshot d : snap.getDocuments()) {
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
                            empOvertime.add(log);
                        }
                        Collections.sort(empOvertime, (a, b) -> String.valueOf(b.workDate).compareTo(String.valueOf(a.workDate)));
                        applyFilterAndBind();
                    });

            FirebaseManager.attendanceLogsRef().whereEqualTo("employeeId", empId).get()
                    .addOnSuccessListener(snap -> {
                        empAttendance.clear();
                        for (DocumentSnapshot d : snap.getDocuments()) {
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
                            empAttendance.add(log);
                        }
                        Collections.sort(empAttendance, (a, b) -> String.valueOf(b.punchDate).compareTo(String.valueOf(a.punchDate)));
                        applyFilterAndBind();
                    });
        }
    }

    private boolean belongsToEmployee(CompletedProject p) {
        if (empId == null) return false;
        if (empId.equals(p.employeeId)) return true;
        if (p.technicians != null) {
            for (Map<String, Object> m : p.technicians) {
                Object tid = m.get("employeeId");
                if (empId.equals(tid)) return true;
            }
        }
        return false;
    }

    private void applyFilterAndBind() {
        if (projectAdapter == null) return;
        boolean isAr = LocalePrefs.isArabic(this);
        String q = etDetailSearch.getText().toString().trim().toLowerCase();
        String dateFilter = etDetailDateFilter.getText().toString().trim().toLowerCase();

        if ("overtime".equals(activeCategory)) {
            List<OvertimeLog> filtered = new ArrayList<>();
            for (OvertimeLog log : empOvertime) {
                if (!dateFilter.isEmpty() && (log.workDate == null || !log.workDate.toLowerCase().contains(dateFilter))) {
                    continue;
                }
                if (!q.isEmpty()) {
                    String notes = log.notes != null ? log.notes.toLowerCase() : "";
                    String date = log.workDate != null ? log.workDate.toLowerCase() : "";
                    String shift = log.shiftType != null ? log.shiftType.toLowerCase() : "";
                    String hrs = String.valueOf(log.overtimeHours);
                    if (!notes.contains(q) && !date.contains(q) && !shift.contains(q) && !hrs.contains(q)) {
                        continue;
                    }
                }
                filtered.add(log);
            }
            rvDetailRecords.setAdapter(overtimeAdapter);
            overtimeAdapter.submitList(filtered);
            updateCountAndEmpty(filtered.size(), isAr);
        } else if ("attendance".equals(activeCategory)) {
            List<AttendanceLog> filtered = new ArrayList<>();
            for (AttendanceLog log : empAttendance) {
                if (!dateFilter.isEmpty() && (log.punchDate == null || !log.punchDate.toLowerCase().contains(dateFilter))) {
                    continue;
                }
                if (!q.isEmpty()) {
                    String areaAr = log.areaAr != null ? log.areaAr.toLowerCase() : "";
                    String areaEn = log.areaEn != null ? log.areaEn.toLowerCase() : "";
                    String pType = log.punchType != null ? log.punchType.toLowerCase() : "";
                    String pDate = log.punchDate != null ? log.punchDate.toLowerCase() : "";
                    String pTime = log.punchTimeLabel != null ? log.punchTimeLabel.toLowerCase() : "";
                    if (!areaAr.contains(q) && !areaEn.contains(q) && !pType.contains(q) && !pDate.contains(q) && !pTime.contains(q)) {
                        continue;
                    }
                }
                filtered.add(log);
            }
            rvDetailRecords.setAdapter(attendanceAdapter);
            attendanceAdapter.submitList(filtered);
            updateCountAndEmpty(filtered.size(), isAr);
        } else {
            List<CompletedProject> filtered = new ArrayList<>();
            for (CompletedProject p : empProjects) {
                if (!dateFilter.isEmpty() && (p.completionDate == null || !p.completionDate.toLowerCase().contains(dateFilter))) {
                    continue;
                }
                if (!q.isEmpty()) {
                    String cName = p.contractName != null ? p.contractName.toLowerCase() : "";
                    String cNum = p.contractNumber != null ? p.contractNumber.toLowerCase() : "";
                    String area = p.locationArea != null ? p.locationArea.toLowerCase() : "";
                    String notes = p.notes != null ? p.notes.toLowerCase() : "";
                    String dur = p.durationLabel != null ? p.durationLabel.toLowerCase() : "";
                    String st = p.isInProgress() ? "in_progress قيد العمل" : "completed جاهز";
                    if (!cName.contains(q) && !cNum.contains(q) && !area.contains(q) && !notes.contains(q) && !dur.contains(q) && !st.contains(q)) {
                        continue;
                    }
                }
                filtered.add(p);
            }
            rvDetailRecords.setAdapter(projectAdapter);
            projectAdapter.submitList(filtered);
            updateCountAndEmpty(filtered.size(), isAr);
        }
    }

    private void updateCountAndEmpty(int count, boolean isAr) {
        tvDetailCount.setText(isAr ? "عدد النتائج المطابقة: " + count : "Matching records: " + count);
        if (count == 0) {
            tvDetailEmpty.setVisibility(View.VISIBLE);
            tvDetailEmpty.setText(isAr ? "لا توجد سجلات مطابقة لهذا البحث." : "No matching records found.");
        } else {
            tvDetailEmpty.setVisibility(View.GONE);
        }
    }

    private void showProjectDetailsDialog(CompletedProject proj) {
        boolean isAr = LocalePrefs.isArabic(this);
        String statusLabel = proj.isInProgress()
                ? getString(R.string.project_status_in_progress)
                : getString(R.string.project_status_completed);
        String dayAndDate = ProjectAdapter.formatDayAndDate(proj.completionDate, isAr);
        String area = (proj.locationArea != null && !proj.locationArea.isEmpty()) ? proj.locationArea : "-";
        String duration = (proj.durationLabel != null && !proj.durationLabel.isEmpty()) ? proj.durationLabel : "-";
        String notes = (proj.notes != null && !proj.notes.isEmpty()) ? proj.notes : "-";

        String msg = isAr
                ? String.format(Locale.US, "رقم العقد: #%s\nاسم المشروع: %s\nالحالة: %s\nالتاريخ: %s\nالوقت المنجز: %s\nالموقع: %s\nالفنيون: %s\nالملاحظات: %s",
                proj.contractNumber, proj.contractName, statusLabel, dayAndDate, duration, area, proj.formatTechniciansList(), notes)
                : String.format(Locale.US, "Contract #: #%s\nProject: %s\nStatus: %s\nDate: %s\nDuration: %s\nLocation: %s\nTechnicians: %s\nNotes: %s",
                proj.contractNumber, proj.contractName, statusLabel, dayAndDate, duration, area, proj.formatTechniciansList(), notes);

        new AlertDialog.Builder(this)
                .setTitle(R.string.project_full_details_title)
                .setMessage(msg)
                .setPositiveButton(android.R.string.ok, null)
                .show();
    }
}
