package com.ali.hvacdajeej.activities;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.RadioGroup;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.adapters.ProjectAdapter;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.AttendanceLog;
import com.ali.hvacdajeej.models.CompletedProject;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.Employee;
import com.ali.hvacdajeej.models.MonthlyArchive;
import com.ali.hvacdajeej.models.OvertimeLog;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.KuwaitGpsHelper;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.NotificationPrefsHelper;
import com.ali.hvacdajeej.utils.ReportAndArchiveHelper;
import com.ali.hvacdajeej.utils.SessionHelper;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class ProjectsActivity extends AppCompatActivity {

    private LinearLayout cardProjectForm;
    private Spinner spinnerKuwaitArea, spinnerProjectDeptFilter, spinnerProjectStatusFilter, spinnerPeriodMode, spinnerLedgerDeptFilter;
    private RadioGroup rgProjectStatus;
    private EditText etContractName, etContractNumber, etProjectDuration, etProjectNotes, etSearchProject, etLedgerSearch;
    private Button btnProjectsBack, btnSelectTechnicians, btnProjectDetectGps, btnPickCompletionDate, btnSaveProject;
    private Button btnPickLedgerPeriod, btnViewBreakdownArchives, btnSaveMonthArchive, btnExportExcel, btnExportCsv;
    private TextView tvSelectedTechnicians, tvProjectGpsStatus, tvProjectsImmutableNotice, tvLedgerMonthSummary, tvLedgerYearSummary;
    private RecyclerView rvProjects;

    private UserProfile currentProfile;
    private ProjectAdapter adapter;
    private FusedLocationProviderClient fusedLocationClient;
    private final ExecutorService bgExecutor = Executors.newSingleThreadExecutor();
    private final List<Employee> employees = new ArrayList<>();
    private final List<Employee> selectedTechnicians = new ArrayList<>();
    private boolean[] checkedTechnicians = new boolean[0];
    private final List<CompletedProject> allProjects = new ArrayList<>();
    private final List<CompletedProject> filteredProjects = new ArrayList<>();
    private final List<OvertimeLog> allOvertimeLogs = new ArrayList<>();
    private final List<AttendanceLog> allAttendanceLogs = new ArrayList<>();
    private final List<MonthlyArchive> allArchives = new ArrayList<>();
    private final String[] periodModes = {
            ReportAndArchiveHelper.PERIOD_MONTH,
            ReportAndArchiveHelper.PERIOD_DAY,
            ReportAndArchiveHelper.PERIOD_YEAR,
            ReportAndArchiveHelper.PERIOD_ALL
    };
    private String selectedDate;
    private String selectedDeptFilter = "all";
    private String selectedStatusFilter = "all";
    private String selectedLedgerMode = ReportAndArchiveHelper.PERIOD_MONTH;
    private String selectedLedgerDay = ReportAndArchiveHelper.getTodayDateStr();
    private String selectedLedgerMonth = ReportAndArchiveHelper.getCurrentMonthKey();
    private String selectedLedgerYear = ReportAndArchiveHelper.getCurrentYearKey();

    private double projectLat = KuwaitGpsHelper.KUWAIT_AREAS.get(0).lat;
    private double projectLng = KuwaitGpsHelper.KUWAIT_AREAS.get(0).lng;
    private double projectAccuracy = 25.0;
    private String projectLocationSource = "manual";
    private String projectDetectedAreaLabel = "";

    private final ActivityResultLauncher<String[]> locationPermLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), result -> {
                Boolean fine = result.getOrDefault(Manifest.permission.ACCESS_FINE_LOCATION, false);
                Boolean coarse = result.getOrDefault(Manifest.permission.ACCESS_COARSE_LOCATION, false);
                if (Boolean.TRUE.equals(fine) || Boolean.TRUE.equals(coarse)) {
                    detectLiveProjectGps();
                } else {
                    Toast.makeText(this,
                            LocalePrefs.isArabic(this)
                                    ? "تم رفض إذن الموقع، يمكنك اختيار المنطقة يدوياً."
                                    : "Location permission denied; manual area selection active.",
                            Toast.LENGTH_SHORT).show();
                }
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_projects);

        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);
        btnProjectsBack = findViewById(R.id.btnProjectsBack);
        cardProjectForm = findViewById(R.id.cardProjectForm);
        btnSelectTechnicians = findViewById(R.id.btnSelectTechnicians);
        tvSelectedTechnicians = findViewById(R.id.tvSelectedTechnicians);
        spinnerKuwaitArea = findViewById(R.id.spinnerProjectKuwaitArea);
        btnProjectDetectGps = findViewById(R.id.btnProjectDetectGps);
        tvProjectGpsStatus = findViewById(R.id.tvProjectGpsStatus);
        etContractName = findViewById(R.id.etContractName);
        etContractNumber = findViewById(R.id.etContractNumber);
        etProjectDuration = findViewById(R.id.etProjectDuration);
        etProjectNotes = findViewById(R.id.etProjectNotes);
        rgProjectStatus = findViewById(R.id.rgProjectStatus);
        etSearchProject = findViewById(R.id.etSearchProject);
        spinnerProjectDeptFilter = findViewById(R.id.spinnerProjectDeptFilter);
        spinnerProjectStatusFilter = findViewById(R.id.spinnerProjectStatusFilter);
        btnPickCompletionDate = findViewById(R.id.btnPickCompletionDate);
        btnSaveProject = findViewById(R.id.btnSaveProject);
        tvProjectsImmutableNotice = findViewById(R.id.tvProjectsImmutableNotice);
        rvProjects = findViewById(R.id.rvProjects);
        rvProjects.setLayoutManager(new LinearLayoutManager(this));

        tvLedgerMonthSummary = findViewById(R.id.tvLedgerMonthSummary);
        tvLedgerYearSummary = findViewById(R.id.tvLedgerYearSummary);
        spinnerPeriodMode = findViewById(R.id.spinnerPeriodMode);
        btnPickLedgerPeriod = findViewById(R.id.btnPickLedgerPeriod);
        spinnerLedgerDeptFilter = findViewById(R.id.spinnerLedgerDeptFilter);
        etLedgerSearch = findViewById(R.id.etLedgerSearch);
        btnViewBreakdownArchives = findViewById(R.id.btnViewBreakdownArchives);
        btnSaveMonthArchive = findViewById(R.id.btnSaveMonthArchive);
        btnExportExcel = findViewById(R.id.btnExportExcel);
        btnExportCsv = findViewById(R.id.btnExportCsv);
        spinnerLedgerDeptFilter.setVisibility(View.GONE);

        btnProjectsBack.setOnClickListener(v -> finish());
        selectedDate = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().getTime());
        btnPickCompletionDate.setText(selectedDate);
        btnPickCompletionDate.setOnClickListener(v -> showDatePicker());
        btnSelectTechnicians.setOnClickListener(v -> showTechniciansPickerDialog());
        btnProjectDetectGps.setOnClickListener(v -> requestAndDetectGps());
        btnSaveProject.setOnClickListener(v -> saveProject());

        etSearchProject.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { applyProjectFilter(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        setupLedgerControls();
        setupAreaSpinner();
        setupStatusFilterSpinner();

        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                boolean canManageRecords = profile.canViewAllDepartments();
                cardProjectForm.setVisibility(profile.canWriteDepartmentData() ? View.VISIBLE : View.GONE);
                tvProjectsImmutableNotice.setVisibility(!canManageRecords ? View.VISIBLE : View.GONE);
                btnSaveMonthArchive.setVisibility(canManageRecords ? View.VISIBLE : View.GONE);
                setupDeptFilterSpinner(canManageRecords);
                boolean canMarkReady = profile.canWriteDepartmentData() || profile.canViewAllDepartments();
                adapter = new ProjectAdapter(
                        LocalePrefs.isArabic(ProjectsActivity.this),
                        canManageRecords,
                        canMarkReady,
                        new ProjectAdapter.Listener() {
                            @Override
                            public void onViewDetails(CompletedProject proj) {
                                showProjectFullDetailsDialog(proj);
                            }

                            @Override
                            public void onOpenMaps(CompletedProject proj) {
                                if (proj.latitude == null || proj.longitude == null) return;
                                String label = proj.locationArea != null ? proj.locationArea : proj.contractName;
                                String uri = String.format(Locale.US, "geo:%f,%f?q=%f,%f(%s)",
                                        proj.latitude, proj.longitude, proj.latitude, proj.longitude, label);
                                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
                            }

                            @Override
                            public void onMarkReady(CompletedProject proj) {
                                markProjectAsReady(proj);
                            }

                            @Override
                            public void onEdit(CompletedProject proj) {
                                showEditProjectDialog(proj);
                            }

                            @Override
                            public void onDelete(CompletedProject proj) {
                                FirebaseManager.completedProjectsRef().document(proj.id).delete()
                                        .addOnSuccessListener(unused -> loadProjects())
                                        .addOnFailureListener(e -> Toast.makeText(ProjectsActivity.this,
                                                e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
                            }
                        });
                rvProjects.setAdapter(adapter);
                loadEmployees();
                loadProjects();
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
                updateLedgerPeriodButton();
                applyProjectFilter();
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
        updateLedgerPeriodButton();

        btnPickLedgerPeriod.setOnClickListener(v -> {
            Calendar cal = Calendar.getInstance();
            new DatePickerDialog(this, (view, year, month, day) -> {
                selectedLedgerDay = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, day);
                selectedLedgerMonth = String.format(Locale.US, "%04d-%02d", year, month + 1);
                selectedLedgerYear = String.format(Locale.US, "%04d", year);
                updateLedgerPeriodButton();
                applyProjectFilter();
            }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show();
        });

        etLedgerSearch.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { applyProjectFilter(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        btnViewBreakdownArchives.setOnClickListener(v ->
                ReportAndArchiveHelper.showDepartmentBreakdownAndArchiveDialog(
                        this,
                        LocalePrefs.isArabic(this),
                        "projects",
                        allOvertimeLogs,
                        allProjects,
                        allAttendanceLogs,
                        allArchives,
                        selectedLedgerMode,
                        selectedLedgerDay,
                        selectedLedgerMonth,
                        selectedLedgerYear
                ));

        btnSaveMonthArchive.setOnClickListener(v -> saveMonthSummary());
        btnExportExcel.setOnClickListener(v -> exportProjectsSheet("xls"));
        btnExportCsv.setOnClickListener(v -> exportProjectsSheet("csv"));
    }

    private void updateLedgerPeriodButton() {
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

    private void saveMonthSummary() {
        if (currentProfile == null || !currentProfile.canViewAllDepartments()) return;
        boolean isAr = LocalePrefs.isArabic(this);
        new AlertDialog.Builder(this)
                .setTitle(R.string.save_month_btn)
                .setMessage(isAr ? "حفظ ملخص شهر " + selectedLedgerMonth + " في الأرشيف؟"
                        : "Save full monthly summary for " + selectedLedgerMonth + "?")
                .setPositiveButton(android.R.string.ok, (d, w) -> {
                    String uid = FirebaseManager.getAuth().getCurrentUser() != null
                            ? FirebaseManager.getAuth().getCurrentUser().getUid() : currentProfile.uid;
                    String uname = currentProfile.fullName != null ? currentProfile.fullName : "Admin";
                    ReportAndArchiveHelper.saveMonthlyArchive(
                            selectedLedgerMonth,
                            allOvertimeLogs,
                            allProjects,
                            allAttendanceLogs,
                            uid,
                            uname,
                            false,
                            false,
                            (success, err) -> {
                                if (success) {
                                    Toast.makeText(this, isAr ? "تم حفظ الشهر بنجاح" : "Month archived", Toast.LENGTH_SHORT).show();
                                    loadProjects();
                                } else {
                                    Toast.makeText(this, err, Toast.LENGTH_LONG).show();
                                }
                            });
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void exportProjectsSheet(String format) {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String[]> rows = new ArrayList<>();
        rows.add(isAr
                ? new String[]{"التاريخ", "رقم العقد", "اسم المشروع", "الحالة", "القسم", "الوقت المنجز", "المنطقة / الموقع", "الفنيون المشاركون", "ملاحظات"}
                : new String[]{"Date", "Contract #", "Project Name", "Status", "Department", "Time Spent", "Area / Location", "Technicians", "Notes"});

        for (CompletedProject p : filteredProjects) {
            rows.add(new String[]{
                    p.completionDate,
                    p.contractNumber,
                    p.contractName,
                    p.isInProgress() ? getString(R.string.project_status_in_progress) : getString(R.string.project_status_completed),
                    Department.fromId(p.department).getLabel(isAr),
                    p.durationLabel != null ? p.durationLabel : "",
                    p.locationArea != null ? p.locationArea : "",
                    p.formatTechniciansList(),
                    p.notes != null ? p.notes : ""
            });
        }

        List<String[]> deptRows = new ArrayList<>();
        deptRows.add(isAr
                ? new String[]{"القسم", "إجمالي المشاريع", "جاهز / مكتمل", "قيد العمل"}
                : new String[]{"Department", "Total Projects", "Ready", "In Progress"});
        for (ReportAndArchiveHelper.DeptRow r : ReportAndArchiveHelper.buildDepartmentBreakdown(
                isAr, allOvertimeLogs, allProjects, allAttendanceLogs,
                selectedLedgerMode, selectedLedgerDay, selectedLedgerMonth, selectedLedgerYear)) {
            deptRows.add(new String[]{
                    r.label,
                    String.valueOf(r.projectsCount),
                    String.valueOf(r.completedProjects),
                    String.valueOf(r.inProgressProjects)
            });
        }

        ReportAndArchiveHelper.exportSheetReport(
                this,
                isAr,
                format,
                "hvac_dajeej_projects_" + selectedLedgerMonth,
                rows,
                deptRows);
    }

    private void setupDeptFilterSpinner(boolean canViewAll) {
        if (!canViewAll) {
            spinnerProjectDeptFilter.setVisibility(View.GONE);
            selectedDeptFilter = currentProfile.department;
            return;
        }
        boolean isAr = LocalePrefs.isArabic(this);
        spinnerProjectDeptFilter.setVisibility(View.VISIBLE);
        List<String> labels = new ArrayList<>();
        labels.add(getString(R.string.all_departments));
        for (Department d : Department.values()) {
            labels.add(d.getLabel(isAr));
        }
        ArrayAdapter<String> sp = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        sp.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerProjectDeptFilter.setAdapter(sp);
        spinnerProjectDeptFilter.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                selectedDeptFilter = pos == 0 ? "all" : Department.values()[pos - 1].id;
                applyProjectFilter();
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        });
    }

    private void setupStatusFilterSpinner() {
        String[] statusLabels = new String[]{
                getString(R.string.all_statuses),
                getString(R.string.project_status_completed),
                getString(R.string.project_status_in_progress)
        };
        ArrayAdapter<String> sp = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, statusLabels);
        sp.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerProjectStatusFilter.setAdapter(sp);
        spinnerProjectStatusFilter.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                selectedStatusFilter = pos == 0 ? "all" : (pos == 1 ? "completed" : "in_progress");
                applyProjectFilter();
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
    }

    private void setupAreaSpinner() {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String> areas = new ArrayList<>();
        for (KuwaitGpsHelper.KuwaitArea area : KuwaitGpsHelper.KUWAIT_AREAS) {
            areas.add(area.getLabel(isAr));
        }
        ArrayAdapter<String> sp = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, areas);
        sp.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerKuwaitArea.setAdapter(sp);
        spinnerKuwaitArea.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                if ("gps".equals(projectLocationSource)) return;
                KuwaitGpsHelper.KuwaitArea selected = KuwaitGpsHelper.KUWAIT_AREAS.get(pos);
                projectLat = selected.lat;
                projectLng = selected.lng;
                projectAccuracy = 25.0;
                projectDetectedAreaLabel = selected.getLabel(isAr);
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        });
    }

    private void requestAndDetectGps() {
        boolean fineGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        if (fineGranted) {
            detectLiveProjectGps();
        } else {
            locationPermLauncher.launch(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
            });
        }
    }

    @SuppressLint("MissingPermission")
    private void detectLiveProjectGps() {
        boolean isAr = LocalePrefs.isArabic(this);
        tvProjectGpsStatus.setVisibility(View.VISIBLE);
        tvProjectGpsStatus.setText(isAr ? "جاري تحديد موقع المشروع عبر GPS…" : "Detecting project GPS location…");
        fusedLocationClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                .addOnSuccessListener(location -> {
                    if (location == null) {
                        Toast.makeText(this,
                                isAr ? "تعذر التقاط إشارة GPS حالياً." : "Unable to obtain GPS signal right now.",
                                Toast.LENGTH_SHORT).show();
                        if (!"gps".equals(projectLocationSource)) {
                            tvProjectGpsStatus.setVisibility(View.GONE);
                        }
                        return;
                    }
                    double lat = location.getLatitude();
                    double lng = location.getLongitude();
                    double acc = location.hasAccuracy() ? location.getAccuracy() : 15.0;
                    bgExecutor.execute(() -> {
                        KuwaitGpsHelper.ResolvedArea resolved = KuwaitGpsHelper.resolveKuwaitAreaSync(this, lat, lng);
                        runOnUiThread(() -> {
                            projectLat = lat;
                            projectLng = lng;
                            projectAccuracy = acc;
                            projectLocationSource = "gps";
                            projectDetectedAreaLabel = isAr ? resolved.areaAr : resolved.areaEn;
                            tvProjectGpsStatus.setVisibility(View.VISIBLE);
                            tvProjectGpsStatus.setText(String.format(Locale.US,
                                    "GPS: %s • (%.4f, %.4f)",
                                    projectDetectedAreaLabel, projectLat, projectLng));
                        });
                    });
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_SHORT).show());
    }

    private void showDatePicker() {
        Calendar cal = Calendar.getInstance();
        new DatePickerDialog(this, (view, year, month, day) -> {
            selectedDate = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, day);
            btnPickCompletionDate.setText(selectedDate);
        }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show();
    }

    private void loadEmployees() {
        (currentProfile.canViewAllDepartments()
                ? FirebaseManager.employeesRef().get()
                : FirebaseManager.employeesRef().whereEqualTo("department", currentProfile.department).get())
                .addOnSuccessListener(snap -> {
                    employees.clear();
                    for (DocumentSnapshot d : snap.getDocuments()) {
                        Employee emp = new Employee();
                        emp.id = d.getId();
                        emp.employeeNumber = d.getString("employeeNumber");
                        emp.name = d.getString("name");
                        emp.phone = d.getString("phone");
                        emp.jobTitle = d.getString("jobTitle");
                        emp.department = d.getString("department");
                        employees.add(emp);
                    }
                    checkedTechnicians = new boolean[employees.size()];
                    selectedTechnicians.clear();
                    updateSelectedTechniciansLabel();
                });
    }

    private void showTechniciansPickerDialog() {
        boolean isAr = LocalePrefs.isArabic(this);
        if (employees.isEmpty()) {
            Toast.makeText(this, isAr ? "لا يوجد فنيون متاحون حالياً" : "No technicians available yet", Toast.LENGTH_SHORT).show();
            return;
        }
        String[] labels = new String[employees.size()];
        for (int i = 0; i < employees.size(); i++) {
            Employee emp = employees.get(i);
            labels[i] = emp.name + " (#" + emp.employeeNumber + ")";
        }
        boolean[] tempChecked = Arrays.copyOf(checkedTechnicians, checkedTechnicians.length);
        new AlertDialog.Builder(this)
                .setTitle(R.string.select_technicians_btn)
                .setMultiChoiceItems(labels, tempChecked, (dialog, which, isChecked) -> tempChecked[which] = isChecked)
                .setPositiveButton(android.R.string.ok, (dialog, which) -> {
                    checkedTechnicians = tempChecked;
                    selectedTechnicians.clear();
                    for (int i = 0; i < employees.size(); i++) {
                        if (checkedTechnicians[i]) {
                            selectedTechnicians.add(employees.get(i));
                        }
                    }
                    updateSelectedTechniciansLabel();
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void updateSelectedTechniciansLabel() {
        if (selectedTechnicians.isEmpty()) {
            tvSelectedTechnicians.setVisibility(View.GONE);
            tvSelectedTechnicians.setText("");
            return;
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < selectedTechnicians.size(); i++) {
            Employee e = selectedTechnicians.get(i);
            if (i > 0) sb.append(" ، ");
            sb.append(e.name).append(" (#").append(e.employeeNumber).append(")");
        }
        tvSelectedTechnicians.setText(sb.toString());
        tvSelectedTechnicians.setVisibility(View.VISIBLE);
    }

    private void loadProjects() {
        (currentProfile.canViewAllDepartments()
                ? FirebaseManager.completedProjectsRef().get()
                : FirebaseManager.completedProjectsRef().whereEqualTo("department", currentProfile.department).get())
                .addOnSuccessListener(snap -> {
                    allProjects.clear();
                    allProjects.addAll(ReportAndArchiveHelper.parseProjectDocs(snap.getDocuments()));
                    applyProjectFilter();
                });

        if (currentProfile != null && currentProfile.canViewAllDepartments()) {
            FirebaseManager.overtimeLogsRef().get().addOnSuccessListener(snap -> {
                allOvertimeLogs.clear();
                allOvertimeLogs.addAll(ReportAndArchiveHelper.parseOvertimeDocs(snap.getDocuments()));
            });
            FirebaseManager.attendanceLogsRef().get().addOnSuccessListener(snap -> {
                allAttendanceLogs.clear();
                allAttendanceLogs.addAll(ReportAndArchiveHelper.parseAttendanceDocs(snap.getDocuments()));
            });
            FirebaseManager.monthlyArchivesRef().get().addOnSuccessListener(snap -> {
                allArchives.clear();
                allArchives.addAll(ReportAndArchiveHelper.parseArchiveDocs(snap.getDocuments()));
            });
        }
    }

    private void applyProjectFilter() {
        if (adapter == null) return;
        String q1 = etSearchProject.getText().toString().trim().toLowerCase();
        String q2 = etLedgerSearch != null ? etLedgerSearch.getText().toString().trim().toLowerCase() : "";
        String query = !q2.isEmpty() ? q2 : q1;
        boolean isAr = LocalePrefs.isArabic(this);

        int monthCount = 0;
        int yearCount = 0;
        filteredProjects.clear();

        for (CompletedProject p : allProjects) {
            if (!"all".equals(selectedDeptFilter) && !selectedDeptFilter.equals(p.department)) {
                continue;
            }
            if (p.completionDate != null && p.completionDate.startsWith(selectedLedgerMonth)) {
                monthCount++;
            }
            if (p.completionDate != null && p.completionDate.startsWith(selectedLedgerYear)) {
                yearCount++;
            }
            if (!ReportAndArchiveHelper.matchesPeriod(
                    p.completionDate, selectedLedgerMode, selectedLedgerDay, selectedLedgerMonth, selectedLedgerYear)) {
                continue;
            }
            String normalizedStatus = p.isInProgress() ? "in_progress" : "completed";
            if (!"all".equals(selectedStatusFilter) && !selectedStatusFilter.equals(normalizedStatus)) {
                continue;
            }
            if (!query.isEmpty()) {
                String cName = p.contractName != null ? p.contractName.toLowerCase() : "";
                String cNum = p.contractNumber != null ? p.contractNumber.toLowerCase() : "";
                String area = p.locationArea != null ? p.locationArea.toLowerCase() : "";
                String dateStr = p.completionDate != null ? p.completionDate.toLowerCase() : "";
                String dayAndDate = ProjectAdapter.formatDayAndDate(p.completionDate, isAr).toLowerCase();
                String dur = p.durationLabel != null ? p.durationLabel.toLowerCase() : "";
                String notes = p.notes != null ? p.notes.toLowerCase() : "";
                String deptLabel = Department.fromId(p.department).getLabel(isAr).toLowerCase();
                String techs = p.formatTechniciansList().toLowerCase();
                if (!cName.contains(query) && !cNum.contains(query) && !area.contains(query)
                        && !dateStr.contains(query) && !dayAndDate.contains(query)
                        && !dur.contains(query) && !notes.contains(query)
                        && !deptLabel.contains(query) && !techs.contains(query)) {
                    continue;
                }
            }
            filteredProjects.add(p);
        }

        if (tvLedgerMonthSummary != null) {
            tvLedgerMonthSummary.setText(String.format(Locale.US, isAr ? "%d مشروع" : "%d projects", monthCount));
        }
        if (tvLedgerYearSummary != null) {
            tvLedgerYearSummary.setText(String.format(Locale.US, isAr ? "%d مشروع" : "%d projects", yearCount));
        }
        adapter.submitList(new ArrayList<>(filteredProjects));
    }

    private void showProjectFullDetailsDialog(CompletedProject proj) {
        boolean isAr = LocalePrefs.isArabic(this);
        String deptLabel = Department.fromId(proj.department).getLabel(isAr);
        String dayAndDate = ProjectAdapter.formatDayAndDate(proj.completionDate, isAr);
        String area = (proj.locationArea != null && !proj.locationArea.isEmpty()) ? proj.locationArea : "-";
        String duration = (proj.durationLabel != null && !proj.durationLabel.isEmpty()) ? proj.durationLabel : "-";
        String notes = (proj.notes != null && !proj.notes.isEmpty()) ? proj.notes : (isAr ? "لا توجد ملاحظات" : "No notes");

        StringBuilder techSb = new StringBuilder();
        if (proj.technicians != null && !proj.technicians.isEmpty()) {
            for (Map<String, Object> m : proj.technicians) {
                String tid = String.valueOf(m.get("employeeId"));
                String num = String.valueOf(m.get("employeeNumber"));
                String name = String.valueOf(m.get("employeeName"));
                String extra = "";
                for (Employee emp : employees) {
                    if (emp.id.equals(tid)) {
                        String jt = emp.jobTitle != null && !emp.jobTitle.isEmpty() ? emp.jobTitle : "";
                        String ph = emp.phone != null && !emp.phone.isEmpty() ? emp.phone : "";
                        if (!jt.isEmpty() || !ph.isEmpty()) {
                            extra = " (" + jt + (!jt.isEmpty() && !ph.isEmpty() ? " • " : "") + ph + ")";
                        }
                        break;
                    }
                }
                techSb.append("• ").append(name).append(" (#").append(num).append(")").append(extra).append("\n");
            }
        } else {
            techSb.append("• ").append(proj.employeeName).append(" (#").append(proj.employeeNumber).append(")\n");
        }

        String gpsLine = "-";
        if (proj.latitude != null && proj.longitude != null) {
            String src = "gps".equals(proj.locationSource)
                    ? (isAr ? "GPS مباشر" : "Live GPS")
                    : (isAr ? "تحديد يدوي" : "Manual");
            String acc = proj.accuracyMeters != null && proj.accuracyMeters > 0
                    ? String.format(Locale.US, " (±%.0fm)", proj.accuracyMeters)
                    : "";
            gpsLine = String.format(Locale.US, "%s — (%.5f, %.5f)%s", src, proj.latitude, proj.longitude, acc);
        }

        String statusLabel = proj.isInProgress()
                ? getString(R.string.project_status_in_progress)
                : getString(R.string.project_status_completed);

        String message = isAr
                ? String.format(Locale.US,
                "رقم العقد: #%s\nاسم المشروع: %s\nالحالة: %s\nالقسم: %s\nاليوم والتاريخ: %s\nالوقت المنجز: %s\nالمنطقة / الموقع: %s\nإحداثيات GPS: %s\n\nالفنيون المشاركون:\n%s\nالملاحظات:\n%s",
                proj.contractNumber, proj.contractName, statusLabel, deptLabel, dayAndDate, duration, area, gpsLine, techSb.toString().trim(), notes)
                : String.format(Locale.US,
                "Contract #: #%s\nProject Name: %s\nStatus: %s\nDepartment: %s\nDay & Date: %s\nTime Spent: %s\nArea / Location: %s\nGPS Coordinates: %s\n\nTechnicians:\n%s\nNotes:\n%s",
                proj.contractNumber, proj.contractName, statusLabel, deptLabel, dayAndDate, duration, area, gpsLine, techSb.toString().trim(), notes);

        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle(R.string.project_full_details_title)
                .setMessage(message)
                .setPositiveButton(android.R.string.ok, null);

        if (proj.latitude != null && proj.longitude != null) {
            builder.setNeutralButton(R.string.open_map, (d, w) -> {
                String label = proj.locationArea != null ? proj.locationArea : proj.contractName;
                String uri = String.format(Locale.US, "geo:%f,%f?q=%f,%f(%s)",
                        proj.latitude, proj.longitude, proj.latitude, proj.longitude, label);
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
            });
        }
        if (currentProfile != null && currentProfile.canViewAllDepartments()) {
            builder.setNegativeButton(R.string.edit_label, (d, w) -> showEditProjectDialog(proj));
        } else if (proj.isInProgress() && currentProfile != null && currentProfile.canWriteDepartmentData()) {
            builder.setNegativeButton(R.string.mark_project_ready, (d, w) -> markProjectAsReady(proj));
        }
        builder.show();
    }

    private void markProjectAsReady(CompletedProject proj) {
        if (proj == null || !proj.isInProgress() || FirebaseManager.getAuth().getCurrentUser() == null) return;
        FirebaseManager.completedProjectsRef().document(proj.id)
                .update("projectStatus", "completed")
                .addOnSuccessListener(unused -> {
                    String actorUid = FirebaseManager.getAuth().getCurrentUser().getUid();
                    String actorName = currentProfile != null && currentProfile.fullName != null ? currentProfile.fullName : "HVAC";
                    String areaLabel = proj.locationArea != null ? proj.locationArea : "-";
                    NotificationPrefsHelper.sendActivityAlert(
                            "project_completed",
                            proj.department,
                            "اكتمل المشروع وتحوّل إلى جاهز",
                            "Project Marked Ready",
                            proj.contractName + " (#" + proj.contractNumber + ") • " + areaLabel,
                            proj.contractName + " (#" + proj.contractNumber + ") • " + areaLabel,
                            actorUid,
                            actorName,
                            "projects",
                            proj.id
                    );
                    loadProjects();
                    Toast.makeText(this, R.string.project_marked_ready_toast, Toast.LENGTH_SHORT).show();
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
    }

    private void showEditProjectDialog(CompletedProject proj) {
        if (currentProfile == null || !currentProfile.canViewAllDepartments()) return;
        boolean isAr = LocalePrefs.isArabic(this);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (18 * getResources().getDisplayMetrics().density);
        container.setPadding(pad, pad / 2, pad, 0);

        EditText etName = new EditText(this);
        etName.setHint(R.string.contract_name_hint);
        etName.setText(proj.contractName);
        container.addView(etName);

        EditText etNum = new EditText(this);
        etNum.setHint(R.string.contract_number_hint);
        etNum.setText(proj.contractNumber);
        container.addView(etNum);

        EditText etDuration = new EditText(this);
        etDuration.setHint(R.string.project_duration_hint);
        etDuration.setText(proj.durationLabel != null ? proj.durationLabel : "");
        container.addView(etDuration);

        EditText etDate = new EditText(this);
        etDate.setHint(R.string.completion_date_label);
        etDate.setText(proj.completionDate);
        container.addView(etDate);

        EditText etArea = new EditText(this);
        etArea.setHint(isAr ? "منطقة العمل / الموقع" : "Work Area / Location");
        etArea.setText(proj.locationArea != null ? proj.locationArea : "");
        container.addView(etArea);

        EditText etNotes = new EditText(this);
        etNotes.setHint(R.string.notes_hint);
        etNotes.setText(proj.notes != null ? proj.notes : "");
        container.addView(etNotes);

        Spinner spStatus = new Spinner(this);
        String[] statusOpts = new String[]{
                getString(R.string.project_status_completed),
                getString(R.string.project_status_in_progress)
        };
        ArrayAdapter<String> stAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, statusOpts);
        stAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spStatus.setAdapter(stAdapter);
        spStatus.setSelection(proj.isInProgress() ? 1 : 0);
        container.addView(spStatus);

        new AlertDialog.Builder(this)
                .setTitle(R.string.edit_project_title)
                .setView(container)
                .setPositiveButton(R.string.save_changes, (dialog, which) -> {
                    String cName = etName.getText().toString().trim();
                    String cNum = etNum.getText().toString().trim();
                    String dur = etDuration.getText().toString().trim();
                    String dateStr = etDate.getText().toString().trim();
                    String areaStr = etArea.getText().toString().trim();
                    String notesStr = etNotes.getText().toString().trim();
                    String newStatus = spStatus.getSelectedItemPosition() == 1 ? "in_progress" : "completed";

                    if (cName.length() < 2 || cNum.isEmpty() || dur.isEmpty() || !dateStr.matches("^\\d{4}-\\d{2}-\\d{2}$")) {
                        Toast.makeText(this,
                                isAr ? "تحقق من اسم المشروع ورقمه والوقت والتاريخ (YYYY-MM-DD)" : "Check project name, number, time spent, and date (YYYY-MM-DD)",
                                Toast.LENGTH_LONG).show();
                        return;
                    }

                    Map<String, Object> updates = new HashMap<>();
                    updates.put("contractName", cName);
                    updates.put("contractNumber", cNum);
                    updates.put("durationLabel", dur);
                    updates.put("completionDate", dateStr);
                    updates.put("locationArea", areaStr);
                    updates.put("notes", notesStr);
                    updates.put("projectStatus", newStatus);

                    FirebaseManager.completedProjectsRef().document(proj.id).update(updates)
                            .addOnSuccessListener(unused -> {
                                loadProjects();
                                Toast.makeText(this, isAr ? "تم تحديث المشروع" : "Project updated", Toast.LENGTH_SHORT).show();
                            })
                            .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void saveProject() {
        if (FirebaseManager.getAuth().getCurrentUser() == null) return;
        boolean isAr = LocalePrefs.isArabic(this);

        if (selectedTechnicians.isEmpty()) {
            Toast.makeText(this, isAr ? "اختر فنياً واحداً على الأقل" : "Select at least one technician", Toast.LENGTH_SHORT).show();
            return;
        }

        String contractName = etContractName.getText().toString().trim();
        String contractNumber = etContractNumber.getText().toString().trim();
        String durationLabel = etProjectDuration.getText().toString().trim();
        if (contractName.length() < 2 || contractNumber.isEmpty() || durationLabel.isEmpty()) {
            Toast.makeText(this,
                    isAr ? "أدخل اسم المشروع ورقمه والوقت المنجز" : "Enter project name, number, and time spent",
                    Toast.LENGTH_SHORT).show();
            return;
        }

        Employee primary = selectedTechnicians.get(0);
        List<Map<String, Object>> techPayload = new ArrayList<>();
        for (Employee t : selectedTechnicians) {
            Map<String, Object> m = new HashMap<>();
            m.put("employeeId", t.id);
            m.put("employeeNumber", t.employeeNumber);
            m.put("employeeName", t.name);
            techPayload.add(m);
        }

        KuwaitGpsHelper.KuwaitArea spinnerArea = KuwaitGpsHelper.KUWAIT_AREAS.get(spinnerKuwaitArea.getSelectedItemPosition());
        String areaLabel = "gps".equals(projectLocationSource) && !projectDetectedAreaLabel.isEmpty()
                ? projectDetectedAreaLabel
                : spinnerArea.getLabel(isAr);
        String notes = etProjectNotes.getText().toString().trim();

        String projectStatus = rgProjectStatus.getCheckedRadioButtonId() == R.id.rbProjectInProgress
                ? "in_progress"
                : "completed";

        Map<String, Object> doc = new HashMap<>();
        doc.put("employeeId", primary.id);
        doc.put("employeeNumber", primary.employeeNumber);
        doc.put("employeeName", primary.name);
        doc.put("technicians", techPayload);
        doc.put("durationLabel", durationLabel);
        doc.put("contractName", contractName);
        doc.put("contractNumber", contractNumber);
        doc.put("department", primary.department);
        doc.put("locationArea", areaLabel);
        doc.put("latitude", projectLat);
        doc.put("longitude", projectLng);
        doc.put("accuracyMeters", projectAccuracy);
        doc.put("locationSource", projectLocationSource);
        String visitTimeLabel = new SimpleDateFormat("HH:mm", Locale.US).format(Calendar.getInstance().getTime());
        doc.put("completionDate", selectedDate);
        doc.put("visitTimeLabel", visitTimeLabel);
        doc.put("projectStatus", projectStatus);
        doc.put("notes", notes);
        doc.put("loggedByUid", FirebaseManager.getAuth().getCurrentUser().getUid());
        doc.put("createdAt", FieldValue.serverTimestamp());

        FirebaseManager.completedProjectsRef().add(doc)
                .addOnSuccessListener(ref -> {
                    String actorUid = FirebaseManager.getAuth().getCurrentUser().getUid();
                    String actorName = currentProfile != null && currentProfile.fullName != null ? currentProfile.fullName : "HVAC";
                    boolean isInProg = "in_progress".equals(projectStatus);
                    NotificationPrefsHelper.sendActivityAlert(
                            isInProg ? "project_in_progress" : "project_completed",
                            primary.department,
                            isInProg ? "مشروع قيد العمل (يحتاج وقت)" : "تم إنجاز مشروع جديد",
                            isInProg ? "Project In Progress" : "Completed Project Saved",
                            contractName + " (#" + contractNumber + ") • " + areaLabel,
                            contractName + " (#" + contractNumber + ") • " + areaLabel,
                            actorUid,
                            actorName,
                            "projects",
                            ref.getId()
                    );
                    etContractName.setText("");
                    etContractNumber.setText("");
                    etProjectDuration.setText("");
                    etProjectNotes.setText("");
                    rgProjectStatus.check(R.id.rbProjectCompleted);
                    projectLocationSource = "manual";
                    projectDetectedAreaLabel = spinnerArea.getLabel(isAr);
                    projectLat = spinnerArea.lat;
                    projectLng = spinnerArea.lng;
                    projectAccuracy = 25.0;
                    tvProjectGpsStatus.setVisibility(View.GONE);
                    Arrays.fill(checkedTechnicians, false);
                    selectedTechnicians.clear();
                    updateSelectedTechniciansLabel();
                    loadProjects();
                    Toast.makeText(this, isAr ? "تم حفظ المشروع" : "Project saved", Toast.LENGTH_SHORT).show();
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        bgExecutor.shutdown();
    }
}
