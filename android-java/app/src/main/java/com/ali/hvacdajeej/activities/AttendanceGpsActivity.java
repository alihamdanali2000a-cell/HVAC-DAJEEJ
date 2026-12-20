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
import com.ali.hvacdajeej.adapters.AttendanceAdapter;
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
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class AttendanceGpsActivity extends AppCompatActivity {

    private LinearLayout cardAttendanceForm, cardPeriodLedger;
    private Spinner spinnerEmployee, spinnerManualArea, spinnerPeriodMode, spinnerLedgerDeptFilter;
    private Button btnAttendanceBack, btnDetectGps, btnPunchIn, btnPunchOut;
    private Button btnPickLedgerPeriod, btnViewBreakdownArchives, btnSaveMonthArchive, btnExportExcel, btnExportCsv;
    private EditText etLedgerSearch;
    private TextView tvDetectedGpsArea, tvAttendanceAdminNotice, tvLedgerMonthSummary, tvLedgerYearSummary;
    private RecyclerView rvAttendanceLogs;

    private UserProfile currentProfile;
    private AttendanceAdapter adapter;
    private FusedLocationProviderClient fusedLocationClient;
    private final ExecutorService bgExecutor = Executors.newSingleThreadExecutor();
    private final List<Employee> employees = new ArrayList<>();
    private final List<AttendanceLog> allAttendanceLogs = new ArrayList<>();
    private final List<AttendanceLog> filteredAttendanceLogs = new ArrayList<>();
    private final List<OvertimeLog> allOvertimeLogs = new ArrayList<>();
    private final List<CompletedProject> allProjects = new ArrayList<>();
    private final List<MonthlyArchive> allArchives = new ArrayList<>();

    private final String[] periodModes = {
            ReportAndArchiveHelper.PERIOD_MONTH,
            ReportAndArchiveHelper.PERIOD_DAY,
            ReportAndArchiveHelper.PERIOD_YEAR,
            ReportAndArchiveHelper.PERIOD_ALL
    };

    private String selectedLedgerMode = ReportAndArchiveHelper.PERIOD_MONTH;
    private String selectedLedgerDay = ReportAndArchiveHelper.getTodayDateStr();
    private String selectedLedgerMonth = ReportAndArchiveHelper.getCurrentMonthKey();
    private String selectedLedgerYear = ReportAndArchiveHelper.getCurrentYearKey();
    private String selectedLedgerDept = "all";

    private double currentLat = KuwaitGpsHelper.KUWAIT_AREAS.get(0).lat;
    private double currentLng = KuwaitGpsHelper.KUWAIT_AREAS.get(0).lng;
    private double currentAccuracy = 15.0;
    private String currentAreaAr = KuwaitGpsHelper.KUWAIT_AREAS.get(0).ar;
    private String currentAreaEn = KuwaitGpsHelper.KUWAIT_AREAS.get(0).en;
    private String currentLocationSource = "manual";

    private final ActivityResultLauncher<String[]> locationPermLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), result -> {
                Boolean fine = result.getOrDefault(Manifest.permission.ACCESS_FINE_LOCATION, false);
                Boolean coarse = result.getOrDefault(Manifest.permission.ACCESS_COARSE_LOCATION, false);
                if (Boolean.TRUE.equals(fine) || Boolean.TRUE.equals(coarse)) {
                    detectLiveKuwaitGps();
                } else {
                    Toast.makeText(this,
                            LocalePrefs.isArabic(this) ? "تم رفض إذن الموقع، يمكنك اختيار المنطقة يدوياً." : "Location permission denied; manual area selection active.",
                            Toast.LENGTH_SHORT).show();
                }
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_attendance_gps);

        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);
        btnAttendanceBack = findViewById(R.id.btnAttendanceBack);
        cardAttendanceForm = findViewById(R.id.cardAttendanceForm);
        spinnerEmployee = findViewById(R.id.spinnerAttendanceEmployee);
        spinnerManualArea = findViewById(R.id.spinnerManualKuwaitArea);
        btnDetectGps = findViewById(R.id.btnDetectGps);
        btnPunchIn = findViewById(R.id.btnPunchIn);
        btnPunchOut = findViewById(R.id.btnPunchOut);
        tvDetectedGpsArea = findViewById(R.id.tvDetectedGpsArea);
        tvAttendanceAdminNotice = findViewById(R.id.tvAttendanceAdminNotice);
        rvAttendanceLogs = findViewById(R.id.rvAttendanceLogs);
        rvAttendanceLogs.setLayoutManager(new LinearLayoutManager(this));

        cardPeriodLedger = findViewById(R.id.cardPeriodLedger);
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

        btnAttendanceBack.setOnClickListener(v -> finish());
        setupManualAreaSpinner();
        updateDetectedAreaLabel();
        setupLedgerControls();

        btnDetectGps.setOnClickListener(v -> requestAndDetectGps());
        btnPunchIn.setOnClickListener(v -> submitPunch("check_in"));
        btnPunchOut.setOnClickListener(v -> submitPunch("check_out"));

        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                boolean canViewLogs = profile.canViewAllDepartments();
                cardAttendanceForm.setVisibility(profile.canWriteDepartmentData() ? View.VISIBLE : View.GONE);
                rvAttendanceLogs.setVisibility(canViewLogs ? View.VISIBLE : View.GONE);
                cardPeriodLedger.setVisibility(canViewLogs ? View.VISIBLE : View.GONE);
                tvAttendanceAdminNotice.setVisibility(canViewLogs ? View.GONE : View.VISIBLE);
                adapter = new AttendanceAdapter(
                        LocalePrefs.isArabic(AttendanceGpsActivity.this),
                        profile.canViewAllDepartments(),
                        new AttendanceAdapter.Listener() {
                            @Override
                            public void onOpenMaps(AttendanceLog log) {
                                String uri = String.format(Locale.US, "geo:%f,%f?q=%f,%f(%s)",
                                        log.latitude, log.longitude, log.latitude, log.longitude, log.areaEn);
                                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
                            }

                            @Override
                            public void onDelete(AttendanceLog log) {
                                FirebaseManager.attendanceLogsRef().document(log.id).delete()
                                        .addOnSuccessListener(unused -> loadAttendanceLogs());
                            }
                        }
                );
                rvAttendanceLogs.setAdapter(adapter);
                loadEmployees();
                if (canViewLogs) {
                    btnSaveMonthArchive.setVisibility(View.VISIBLE);
                    setupLedgerDeptSpinner(true);
                    loadAttendanceLogs();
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
                applyAttendanceFilter();
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
        updatePeriodButtonLabel();

        btnPickLedgerPeriod.setOnClickListener(v -> {
            Calendar cal = Calendar.getInstance();
            new DatePickerDialog(this, (view, year, month, day) -> {
                selectedLedgerDay = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, day);
                selectedLedgerMonth = String.format(Locale.US, "%04d-%02d", year, month + 1);
                selectedLedgerYear = String.format(Locale.US, "%04d", year);
                updatePeriodButtonLabel();
                applyAttendanceFilter();
            }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show();
        });

        etLedgerSearch.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { applyAttendanceFilter(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        btnViewBreakdownArchives.setOnClickListener(v ->
                ReportAndArchiveHelper.showDepartmentBreakdownAndArchiveDialog(
                        this,
                        LocalePrefs.isArabic(this),
                        "attendance",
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
        btnExportExcel.setOnClickListener(v -> exportAttendanceSheet("xls"));
        btnExportCsv.setOnClickListener(v -> exportAttendanceSheet("csv"));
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
                applyAttendanceFilter();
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
                                    loadAttendanceLogs();
                                } else {
                                    Toast.makeText(this, err, Toast.LENGTH_LONG).show();
                                }
                            });
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void exportAttendanceSheet(String format) {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String[]> rows = new ArrayList<>();
        rows.add(isAr
                ? new String[]{"التاريخ", "الوقت", "رقم الموظف", "اسم الموظف", "القسم", "النوع", "المنطقة", "المصدر", "Latitude", "Longitude"}
                : new String[]{"Date", "Time", "Emp #", "Employee Name", "Department", "Punch Type", "Area", "Source", "Latitude", "Longitude"});

        for (AttendanceLog a : filteredAttendanceLogs) {
            rows.add(new String[]{
                    a.punchDate,
                    a.punchTimeLabel,
                    a.employeeNumber,
                    a.employeeName,
                    Department.fromId(a.department).getLabel(isAr),
                    "check_in".equals(a.punchType) ? (isAr ? "بصمة دخول" : "Check In") : (isAr ? "بصمة خروج" : "Check Out"),
                    isAr ? a.areaAr : a.areaEn,
                    a.locationSource,
                    String.format(Locale.US, "%.5f", a.latitude),
                    String.format(Locale.US, "%.5f", a.longitude)
            });
        }

        List<String[]> deptRows = new ArrayList<>();
        deptRows.add(isAr
                ? new String[]{"القسم", "إجمالي البصمات", "بصمات الدخول", "بصمات الخروج"}
                : new String[]{"Department", "Total Punches", "Check In", "Check Out"});
        for (ReportAndArchiveHelper.DeptRow r : ReportAndArchiveHelper.buildDepartmentBreakdown(
                isAr, allOvertimeLogs, allProjects, allAttendanceLogs,
                selectedLedgerMode, selectedLedgerDay, selectedLedgerMonth, selectedLedgerYear)) {
            deptRows.add(new String[]{
                    r.label,
                    String.valueOf(r.attendanceCount),
                    String.valueOf(r.checkInCount),
                    String.valueOf(r.checkOutCount)
            });
        }

        ReportAndArchiveHelper.exportSheetReport(
                this,
                isAr,
                format,
                "hvac_dajeej_attendance_" + selectedLedgerMonth,
                rows,
                deptRows);
    }

    private void setupManualAreaSpinner() {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String> labels = new ArrayList<>();
        for (KuwaitGpsHelper.KuwaitArea area : KuwaitGpsHelper.KUWAIT_AREAS) {
            labels.add(area.getLabel(isAr));
        }
        ArrayAdapter<String> sp = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        sp.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerManualArea.setAdapter(sp);
        spinnerManualArea.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) {
                KuwaitGpsHelper.KuwaitArea selected = KuwaitGpsHelper.KUWAIT_AREAS.get(pos);
                currentLat = selected.lat;
                currentLng = selected.lng;
                currentAreaAr = selected.ar;
                currentAreaEn = selected.en;
                currentLocationSource = "manual";
                currentAccuracy = 25.0;
                updateDetectedAreaLabel();
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });
    }

    private void requestAndDetectGps() {
        boolean fineGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        if (fineGranted) {
            detectLiveKuwaitGps();
        } else {
            locationPermLauncher.launch(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
            });
        }
    }

    @SuppressLint("MissingPermission")
    private void detectLiveKuwaitGps() {
        boolean isAr = LocalePrefs.isArabic(this);
        tvDetectedGpsArea.setText(isAr ? "جاري تحديد موقع GPS في الكويت…" : "Detecting live Kuwait GPS location…");
        fusedLocationClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                .addOnSuccessListener(location -> {
                    if (location == null) {
                        Toast.makeText(this,
                                isAr ? "تعذر التقاط إشارة GPS حالياً." : "Unable to obtain GPS signal right now.",
                                Toast.LENGTH_SHORT).show();
                        updateDetectedAreaLabel();
                        return;
                    }
                    double lat = location.getLatitude();
                    double lng = location.getLongitude();
                    double acc = location.hasAccuracy() ? location.getAccuracy() : 15.0;
                    bgExecutor.execute(() -> {
                        KuwaitGpsHelper.ResolvedArea resolved = KuwaitGpsHelper.resolveKuwaitAreaSync(this, lat, lng);
                        runOnUiThread(() -> {
                            currentLat = lat;
                            currentLng = lng;
                            currentAccuracy = acc;
                            currentAreaAr = resolved.areaAr;
                            currentAreaEn = resolved.areaEn;
                            currentLocationSource = "gps";
                            updateDetectedAreaLabel();
                        });
                    });
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_SHORT).show());
    }

    private void updateDetectedAreaLabel() {
        boolean isAr = LocalePrefs.isArabic(this);
        String areaName = isAr ? currentAreaAr : currentAreaEn;
        String mode = "gps".equals(currentLocationSource) ? "GPS" : (isAr ? "اختيار يدوي" : "Manual");
        tvDetectedGpsArea.setText(String.format(Locale.US,
                "%s [%s] • (%.4f, %.4f)",
                areaName, mode, currentLat, currentLng));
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

    private void loadAttendanceLogs() {
        FirebaseManager.attendanceLogsRef().get().addOnSuccessListener(snap -> {
            allAttendanceLogs.clear();
            allAttendanceLogs.addAll(ReportAndArchiveHelper.parseAttendanceDocs(snap.getDocuments()));
            applyAttendanceFilter();
        });
        FirebaseManager.overtimeLogsRef().get().addOnSuccessListener(snap -> {
            allOvertimeLogs.clear();
            allOvertimeLogs.addAll(ReportAndArchiveHelper.parseOvertimeDocs(snap.getDocuments()));
        });
        FirebaseManager.completedProjectsRef().get().addOnSuccessListener(snap -> {
            allProjects.clear();
            allProjects.addAll(ReportAndArchiveHelper.parseProjectDocs(snap.getDocuments()));
        });
        FirebaseManager.monthlyArchivesRef().get().addOnSuccessListener(snap -> {
            allArchives.clear();
            allArchives.addAll(ReportAndArchiveHelper.parseArchiveDocs(snap.getDocuments()));
        });
    }

    private void applyAttendanceFilter() {
        if (adapter == null) return;
        boolean isAr = LocalePrefs.isArabic(this);
        String q = etLedgerSearch.getText().toString().trim().toLowerCase();
        int monthCount = 0;
        int yearCount = 0;
        filteredAttendanceLogs.clear();

        for (AttendanceLog a : allAttendanceLogs) {
            if (!"all".equals(selectedLedgerDept) && !selectedLedgerDept.equals(a.department)) {
                continue;
            }
            if (a.punchDate != null && a.punchDate.startsWith(selectedLedgerMonth)) {
                monthCount++;
            }
            if (a.punchDate != null && a.punchDate.startsWith(selectedLedgerYear)) {
                yearCount++;
            }
            if (!ReportAndArchiveHelper.matchesPeriod(
                    a.punchDate, selectedLedgerMode, selectedLedgerDay, selectedLedgerMonth, selectedLedgerYear)) {
                continue;
            }
            if (!q.isEmpty()) {
                String name = a.employeeName != null ? a.employeeName.toLowerCase() : "";
                String num = a.employeeNumber != null ? a.employeeNumber.toLowerCase() : "";
                String area = (a.areaAr + " " + a.areaEn).toLowerCase();
                String dept = Department.fromId(a.department).getLabel(isAr).toLowerCase();
                String date = a.punchDate != null ? a.punchDate.toLowerCase() : "";
                if (!name.contains(q) && !num.contains(q) && !area.contains(q) && !dept.contains(q) && !date.contains(q)) {
                    continue;
                }
            }
            filteredAttendanceLogs.add(a);
        }

        tvLedgerMonthSummary.setText(String.format(Locale.US, isAr ? "%d بصمة" : "%d punches", monthCount));
        tvLedgerYearSummary.setText(String.format(Locale.US, isAr ? "%d بصمة" : "%d punches", yearCount));
        adapter.submitList(new ArrayList<>(filteredAttendanceLogs));
    }

    private void submitPunch(String punchType) {
        if (employees.isEmpty() || FirebaseManager.getAuth().getCurrentUser() == null) return;
        boolean isAr = LocalePrefs.isArabic(this);
        Employee emp = employees.get(spinnerEmployee.getSelectedItemPosition());

        Date now = new Date();
        String punchDate = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now);
        String punchTimeLabel = new SimpleDateFormat("hh:mm a", Locale.US).format(now);

        Map<String, Object> doc = new HashMap<>();
        doc.put("employeeId", emp.id);
        doc.put("employeeNumber", emp.employeeNumber);
        doc.put("employeeName", emp.name);
        doc.put("department", emp.department);
        doc.put("punchType", punchType);
        doc.put("punchDate", punchDate);
        doc.put("punchTimeLabel", punchTimeLabel);
        doc.put("latitude", currentLat);
        doc.put("longitude", currentLng);
        doc.put("accuracyMeters", currentAccuracy);
        doc.put("areaAr", currentAreaAr);
        doc.put("areaEn", currentAreaEn);
        doc.put("locationSource", currentLocationSource);
        doc.put("loggedByUid", FirebaseManager.getAuth().getCurrentUser().getUid());
        doc.put("createdAt", FieldValue.serverTimestamp());

        FirebaseManager.attendanceLogsRef().add(doc)
                .addOnSuccessListener(ref -> {
                    String actorUid = FirebaseManager.getAuth().getCurrentUser().getUid();
                    String actorName = currentProfile != null && currentProfile.fullName != null ? currentProfile.fullName : "HVAC";
                    NotificationPrefsHelper.recordSelfPunch(this, actorUid, punchType, punchDate);
                    boolean isIn = "check_in".equals(punchType);
                    NotificationPrefsHelper.sendActivityAlert(
                            "attendance_punch",
                            emp.department,
                            isIn ? "بصمة دخول GPS جديدة" : "بصمة خروج GPS جديدة",
                            isIn ? "New GPS Check-In Punch" : "New GPS Check-Out Punch",
                            emp.name + " (#" + emp.employeeNumber + ") • " + currentAreaAr + " (" + punchTimeLabel + ")",
                            emp.name + " (#" + emp.employeeNumber + ") • " + currentAreaEn + " (" + punchTimeLabel + ")",
                            actorUid,
                            actorName,
                            "attendance",
                            ref.getId()
                    );
                    if (currentProfile != null && currentProfile.canViewAllDepartments()) {
                        loadAttendanceLogs();
                    }
                    Toast.makeText(this, isAr ? "تم تسجيل البصمة بنجاح" : "Attendance punch recorded", Toast.LENGTH_SHORT).show();
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        bgExecutor.shutdown();
    }
}
