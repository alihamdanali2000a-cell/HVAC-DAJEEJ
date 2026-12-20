package com.ali.hvacdajeej.activities;

import android.app.AlertDialog;
import android.content.Intent;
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
import com.ali.hvacdajeej.adapters.EmployeeAdapter;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.Employee;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.SessionHelper;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public class EmployeesActivity extends AppCompatActivity {

    private EditText etSearchEmployee;
    private Spinner spinnerDeptFilter;
    private LinearLayout cardEmployeeSummary;
    private TextView tvSummaryHeader, tvSummaryStats;
    private Button btnEmployeesBack, btnSummaryProjects, btnSummaryOvertime, btnSummaryAttendance;
    private RecyclerView rvEmployees;

    private UserProfile currentProfile;
    private EmployeeAdapter adapter;
    private Employee selectedSummaryEmployee;
    private final List<Employee> allEmployees = new ArrayList<>();
    private final Map<String, EmployeeAdapter.EmployeeTotals> totalsMap = new HashMap<>();
    private final Map<String, Set<String>> otDaysPerEmp = new HashMap<>();
    private final Map<String, Set<String>> attDaysPerEmp = new HashMap<>();
    private final Map<String, Double> regHoursPerEmp = new HashMap<>();
    private String selectedDeptFilter = "all";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_employees);

        btnEmployeesBack = findViewById(R.id.btnEmployeesBack);
        etSearchEmployee = findViewById(R.id.etSearchEmployee);
        spinnerDeptFilter = findViewById(R.id.spinnerDeptFilter);
        cardEmployeeSummary = findViewById(R.id.cardEmployeeSummary);
        tvSummaryHeader = findViewById(R.id.tvSummaryHeader);
        tvSummaryStats = findViewById(R.id.tvSummaryStats);
        btnSummaryProjects = findViewById(R.id.btnSummaryProjects);
        btnSummaryOvertime = findViewById(R.id.btnSummaryOvertime);
        btnSummaryAttendance = findViewById(R.id.btnSummaryAttendance);
        rvEmployees = findViewById(R.id.rvEmployees);
        rvEmployees.setLayoutManager(new LinearLayoutManager(this));

        btnEmployeesBack.setOnClickListener(v -> finish());
        btnSummaryProjects.setOnClickListener(v -> openSelectedSummaryCategory("projects"));
        btnSummaryOvertime.setOnClickListener(v -> openSelectedSummaryCategory("overtime"));
        btnSummaryAttendance.setOnClickListener(v -> openSelectedSummaryCategory("attendance"));

        etSearchEmployee.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { applyFilter(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                setupAdapter();
                setupDeptFilter();
                fetchAllRecords();
            }

            @Override
            public void onMissingOrError(@NonNull String reason) {
                Toast.makeText(EmployeesActivity.this, reason, Toast.LENGTH_SHORT).show();
                finish();
            }
        });
    }

    private void setupAdapter() {
        boolean canManageRecords = currentProfile.canViewAllDepartments();
        adapter = new EmployeeAdapter(
                LocalePrefs.isArabic(this),
                canManageRecords,
                canManageRecords,
                new EmployeeAdapter.Listener() {
                    @Override
                    public void onSelectEmployee(Employee emp) {
                        showEmployeeSummary(emp);
                    }

                    @Override
                    public void onOpenCategory(Employee emp, String category) {
                        openEmployeeCategoryPage(emp, category);
                    }

                    @Override
                    public void onEditEmployee(Employee emp) {
                        showEditEmployeeDialog(emp);
                    }

                    @Override
                    public void onDeleteEmployee(Employee emp) {
                        FirebaseManager.employeesRef().document(emp.id).delete()
                                .addOnSuccessListener(unused -> fetchAllRecords())
                                .addOnFailureListener(e -> Toast.makeText(EmployeesActivity.this,
                                        e.getLocalizedMessage(), Toast.LENGTH_SHORT).show());
                    }
                }
        );
        rvEmployees.setAdapter(adapter);
    }

    private void openSelectedSummaryCategory(String category) {
        if (selectedSummaryEmployee != null) {
            openEmployeeCategoryPage(selectedSummaryEmployee, category);
        }
    }

    private void openEmployeeCategoryPage(Employee emp, String category) {
        Intent intent = new Intent(this, EmployeeCategoryDetailActivity.class);
        intent.putExtra(EmployeeCategoryDetailActivity.EXTRA_EMPLOYEE_ID, emp.id);
        intent.putExtra(EmployeeCategoryDetailActivity.EXTRA_EMPLOYEE_NUMBER, emp.employeeNumber);
        intent.putExtra(EmployeeCategoryDetailActivity.EXTRA_EMPLOYEE_NAME, emp.name);
        intent.putExtra(EmployeeCategoryDetailActivity.EXTRA_DEPARTMENT, emp.department);
        intent.putExtra(EmployeeCategoryDetailActivity.EXTRA_CATEGORY, category);
        startActivity(intent);
    }

    private void showEditEmployeeDialog(Employee emp) {
        if (currentProfile == null || !currentProfile.canViewAllDepartments()) return;
        boolean isAr = LocalePrefs.isArabic(this);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (18 * getResources().getDisplayMetrics().density);
        container.setPadding(pad, pad / 2, pad, 0);

        EditText etName = new EditText(this);
        etName.setHint(R.string.employee_name_hint);
        etName.setText(emp.name);
        container.addView(etName);

        EditText etPhone = new EditText(this);
        etPhone.setHint(R.string.phone_hint);
        etPhone.setText(emp.phone != null ? emp.phone : "");
        container.addView(etPhone);

        EditText etJob = new EditText(this);
        etJob.setHint(R.string.job_title_hint);
        etJob.setText(emp.jobTitle != null ? emp.jobTitle : "");
        container.addView(etJob);

        EditText etBaseHours = new EditText(this);
        etBaseHours.setHint(R.string.base_hours_hint);
        etBaseHours.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        etBaseHours.setText(String.valueOf(emp.baseDailyHours));
        container.addView(etBaseHours);

        new AlertDialog.Builder(this)
                .setTitle(R.string.edit_employee_title)
                .setView(container)
                .setPositiveButton(R.string.save_changes, (dialog, which) -> {
                    String name = etName.getText().toString().trim();
                    String phone = etPhone.getText().toString().trim();
                    String jobTitle = etJob.getText().toString().trim();
                    double baseHours;
                    try {
                        baseHours = Double.parseDouble(etBaseHours.getText().toString().trim());
                    } catch (NumberFormatException ex) {
                        Toast.makeText(this, isAr ? "أدخل ساعات دوام صحيحة" : "Enter valid daily hours", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    if (name.length() < 2 || baseHours < 1 || baseHours > 24) {
                        Toast.makeText(this,
                                isAr ? "تحقق من الاسم والساعات (1-24)" : "Check name and base hours (1-24)",
                                Toast.LENGTH_SHORT).show();
                        return;
                    }

                    Map<String, Object> updates = new HashMap<>();
                    updates.put("name", name);
                    updates.put("phone", phone);
                    updates.put("jobTitle", jobTitle);
                    updates.put("baseDailyHours", baseHours);
                    updates.put("updatedAt", FieldValue.serverTimestamp());

                    FirebaseManager.employeesRef().document(emp.id).update(updates)
                            .addOnSuccessListener(unused -> {
                                fetchAllRecords();
                                Toast.makeText(this, isAr ? "تم تحديث بيانات الفني" : "Technician updated", Toast.LENGTH_SHORT).show();
                            })
                            .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void setupDeptFilter() {
        boolean isAr = LocalePrefs.isArabic(this);
        if (!currentProfile.canViewAllDepartments()) {
            spinnerDeptFilter.setVisibility(View.GONE);
            selectedDeptFilter = currentProfile.department;
            return;
        }
        List<String> labels = new ArrayList<>();
        labels.add(getString(R.string.all_departments));
        for (Department d : Department.values()) {
            labels.add(d.getLabel(isAr));
        }
        ArrayAdapter<String> spAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        spAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerDeptFilter.setAdapter(spAdapter);
        spinnerDeptFilter.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                selectedDeptFilter = pos == 0 ? "all" : Department.values()[pos - 1].id;
                applyFilter();
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
    }

    private void fetchAllRecords() {
        boolean allDepts = currentProfile.canViewAllDepartments();
        (allDepts ? FirebaseManager.employeesRef().get()
                : FirebaseManager.employeesRef().whereEqualTo("department", currentProfile.department).get())
                .addOnSuccessListener(empSnap -> {
                    allEmployees.clear();
                    for (DocumentSnapshot d : empSnap.getDocuments()) {
                        Employee emp = new Employee();
                        emp.id = d.getId();
                        emp.employeeNumber = d.getString("employeeNumber");
                        emp.name = d.getString("name");
                        emp.phone = d.getString("phone");
                        emp.jobTitle = d.getString("jobTitle");
                        emp.department = d.getString("department");
                        Double baseH = d.getDouble("baseDailyHours");
                        emp.baseDailyHours = baseH != null ? baseH : 8.0;
                        allEmployees.add(emp);
                    }
                    loadAggregates(allDepts);
                });
    }

    private void loadAggregates(boolean allDepts) {
        totalsMap.clear();
        otDaysPerEmp.clear();
        attDaysPerEmp.clear();
        regHoursPerEmp.clear();

        if (!currentProfile.canViewAllDepartments()) {
            loadProjectsAggregates(false);
            return;
        }

        FirebaseManager.overtimeLogsRef().get()
                .addOnSuccessListener(otSnap -> {
                    for (DocumentSnapshot d : otSnap.getDocuments()) {
                        String empId = d.getString("employeeId");
                        if (empId == null) continue;
                        EmployeeAdapter.EmployeeTotals t = getOrCreateTotals(empId);
                        Double ot = d.getDouble("overtimeHours");
                        Double reg = d.getDouble("regularHours");
                        String workDate = d.getString("workDate");
                        if (ot != null) t.overtimeHours += ot;
                        if (reg != null) regHoursPerEmp.put(empId, regHoursPerEmp.getOrDefault(empId, 0.0) + reg);
                        if (workDate != null) {
                            otDaysPerEmp.computeIfAbsent(empId, k -> new HashSet<>()).add(workDate);
                            t.overtimeDays = otDaysPerEmp.get(empId).size();
                        }
                    }
                    loadAttendanceAggregates(allDepts);
                });
    }

    private void loadAttendanceAggregates(boolean allDepts) {
        FirebaseManager.attendanceLogsRef().get()
                .addOnSuccessListener(attSnap -> {
                    for (DocumentSnapshot d : attSnap.getDocuments()) {
                        String empId = d.getString("employeeId");
                        String punchDate = d.getString("punchDate");
                        if (empId == null || punchDate == null) continue;
                        EmployeeAdapter.EmployeeTotals t = getOrCreateTotals(empId);
                        attDaysPerEmp.computeIfAbsent(empId, k -> new HashSet<>()).add(punchDate);
                        t.attendanceDays = attDaysPerEmp.get(empId).size();
                    }
                    loadProjectsAggregates(allDepts);
                });
    }

    private void loadProjectsAggregates(boolean allDepts) {
        (allDepts ? FirebaseManager.completedProjectsRef().get()
                : FirebaseManager.completedProjectsRef().whereEqualTo("department", currentProfile.department).get())
                .addOnSuccessListener(projSnap -> {
                    for (DocumentSnapshot d : projSnap.getDocuments()) {
                        Set<String> empIds = new HashSet<>();
                        String primaryEmpId = d.getString("employeeId");
                        if (primaryEmpId != null) empIds.add(primaryEmpId);
                        Object rawTechs = d.get("technicians");
                        if (rawTechs instanceof List<?>) {
                            for (Object item : (List<?>) rawTechs) {
                                if (item instanceof Map<?, ?>) {
                                    Object tid = ((Map<?, ?>) item).get("employeeId");
                                    if (tid instanceof String && !((String) tid).isEmpty()) {
                                        empIds.add((String) tid);
                                    }
                                }
                            }
                        }
                        for (String eid : empIds) {
                            getOrCreateTotals(eid).projectsCount += 1;
                        }
                    }
                    applyFilter();
                });
    }

    private EmployeeAdapter.EmployeeTotals getOrCreateTotals(String empId) {
        EmployeeAdapter.EmployeeTotals t = totalsMap.get(empId);
        if (t == null) {
            t = new EmployeeAdapter.EmployeeTotals();
            totalsMap.put(empId, t);
        }
        return t;
    }

    private void applyFilter() {
        String query = etSearchEmployee.getText().toString().trim().toLowerCase();
        List<Employee> filtered = new ArrayList<>();
        for (Employee e : allEmployees) {
            if (!"all".equals(selectedDeptFilter) && !selectedDeptFilter.equals(e.department)) continue;
            if (!query.isEmpty()) {
                String name = e.name != null ? e.name.toLowerCase() : "";
                String num = e.employeeNumber != null ? e.employeeNumber.toLowerCase() : "";
                if (!name.contains(query) && !num.contains(query)) continue;
            }
            filtered.add(e);
        }
        adapter.submitData(filtered, totalsMap);
        if (!currentProfile.canViewAllDepartments()) {
            cardEmployeeSummary.setVisibility(View.GONE);
            return;
        }
        if (!query.isEmpty() && filtered.size() == 1) {
            showEmployeeSummary(filtered.get(0));
        } else if (query.isEmpty()) {
            cardEmployeeSummary.setVisibility(View.GONE);
        }
    }

    private void showEmployeeSummary(Employee emp) {
        if (!currentProfile.canViewAllDepartments()) {
            cardEmployeeSummary.setVisibility(View.GONE);
            return;
        }
        selectedSummaryEmployee = emp;
        boolean isAr = LocalePrefs.isArabic(this);
        EmployeeAdapter.EmployeeTotals t = getOrCreateTotals(emp.id);
        double reg = regHoursPerEmp.getOrDefault(emp.id, 0.0);

        cardEmployeeSummary.setVisibility(View.VISIBLE);
        tvSummaryHeader.setText(emp.name + " (#" + emp.employeeNumber + ")");
        if (isAr) {
            tvSummaryStats.setText(String.format(Locale.US,
                    "القسم: %s\nساعات الأوفر تايم: %.2f ساعة (%d أيام)\nساعات الدوام الأساسية المسجلة: %.1f ساعة\nأيام البصمة: %d أيام | المشاريع المنجزة: %d",
                    Department.fromId(emp.department).getLabel(true),
                    t.overtimeHours, t.overtimeDays, reg, t.attendanceDays, t.projectsCount));
        } else {
            tvSummaryStats.setText(String.format(Locale.US,
                    "Department: %s\nOvertime Hours: %.2fh (%d days)\nLogged Regular Hours: %.1fh\nAttendance Days: %d | Completed Projects: %d",
                    Department.fromId(emp.department).getLabel(false),
                    t.overtimeHours, t.overtimeDays, reg, t.attendanceDays, t.projectsCount));
        }
    }
}
