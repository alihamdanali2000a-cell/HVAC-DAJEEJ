package com.ali.hvacdajeej.activities;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.AttendanceLog;
import com.ali.hvacdajeej.models.CompletedProject;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.MonthlyArchive;
import com.ali.hvacdajeej.models.OvertimeLog;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.ReportAndArchiveHelper;
import com.ali.hvacdajeej.utils.SessionHelper;

import java.util.List;
import java.util.Locale;

public class MainDashboardActivity extends AppCompatActivity {

    private TextView tvWelcomeUser, tvRoleBadge, tvApprovalBanner, tvKpiEmployees, tvKpiOvertimeHours;
    private LinearLayout layoutKpis, layoutNavMenu, cardKpiOvertime;
    private Button btnNavEmployees, btnNavAddEmployee, btnNavOvertime, btnNavProjects, btnNavAttendance, btnNavNotifications, btnNavSettings;
    private Button btnDashboardBack;
    private UserProfile currentProfile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main_dashboard);

        bindViews();
        setupListeners();
    }

    @Override
    protected void onResume() {
        super.onResume();
        loadSession();
    }

    private void bindViews() {
        tvWelcomeUser = findViewById(R.id.tvWelcomeUser);
        tvRoleBadge = findViewById(R.id.tvRoleBadge);
        tvApprovalBanner = findViewById(R.id.tvApprovalBanner);
        tvKpiEmployees = findViewById(R.id.tvKpiEmployees);
        tvKpiOvertimeHours = findViewById(R.id.tvKpiOvertimeHours);
        layoutKpis = findViewById(R.id.layoutKpis);
        cardKpiOvertime = findViewById(R.id.cardKpiOvertime);
        layoutNavMenu = findViewById(R.id.layoutNavMenu);

        btnNavEmployees = findViewById(R.id.btnNavEmployees);
        btnNavAddEmployee = findViewById(R.id.btnNavAddEmployee);
        btnNavOvertime = findViewById(R.id.btnNavOvertime);
        btnNavProjects = findViewById(R.id.btnNavProjects);
        btnNavAttendance = findViewById(R.id.btnNavAttendance);
        btnNavNotifications = findViewById(R.id.btnNavNotifications);
        btnNavSettings = findViewById(R.id.btnNavSettings);
        btnDashboardBack = findViewById(R.id.btnDashboardBack);
    }

    private void setupListeners() {
        btnDashboardBack.setOnClickListener(v -> getOnBackPressedDispatcher().onBackPressed());

        btnNavEmployees.setOnClickListener(v -> startActivity(new Intent(this, EmployeesActivity.class)));
        btnNavAddEmployee.setOnClickListener(v -> startActivity(new Intent(this, AddEmployeeActivity.class)));
        btnNavOvertime.setOnClickListener(v -> startActivity(new Intent(this, OvertimeActivity.class)));
        btnNavProjects.setOnClickListener(v -> startActivity(new Intent(this, ProjectsActivity.class)));
        btnNavAttendance.setOnClickListener(v -> startActivity(new Intent(this, AttendanceGpsActivity.class)));
        btnNavNotifications.setOnClickListener(v -> startActivity(new Intent(this, NotificationsActivity.class)));
        btnNavSettings.setOnClickListener(v -> startActivity(new Intent(this, SettingsActivity.class)));
    }

    private void loadSession() {
        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                renderProfileUi(profile);
                if (!profile.isPendingApproval() && !profile.isRejectedApproval()) {
                    loadKpis(profile);
                }
            }

            @Override
            public void onMissingOrError(@NonNull String reason) {
                Toast.makeText(MainDashboardActivity.this, reason, Toast.LENGTH_SHORT).show();
                startActivity(new Intent(MainDashboardActivity.this, AuthActivity.class));
                finish();
            }
        });
    }

    private void renderProfileUi(@NonNull UserProfile p) {
        boolean isAr = LocalePrefs.isArabic(this);
        tvWelcomeUser.setText(p.fullName != null ? p.fullName : "HVAC Dajeej");

        if (p.isAdmin()) {
            tvRoleBadge.setText(isAr ? "الأدمن العام - صلاحيات كاملة" : "Admin - Full Access");
        } else if (p.isSeniorManager()) {
            tvRoleBadge.setText(isAr ? "مدير أعلى - جميع الأقسام" : "Senior Manager - All Depts");
        } else {
            tvRoleBadge.setText(Department.fromId(p.department).getLabel(isAr));
        }

        if (p.isPendingApproval()) {
            tvApprovalBanner.setVisibility(View.VISIBLE);
            tvApprovalBanner.setText(R.string.pending_approval_banner);
            layoutKpis.setVisibility(View.GONE);
            layoutNavMenu.setVisibility(View.GONE);
            return;
        }
        if (p.isRejectedApproval()) {
            tvApprovalBanner.setVisibility(View.VISIBLE);
            tvApprovalBanner.setText(R.string.rejected_approval_banner);
            layoutKpis.setVisibility(View.GONE);
            layoutNavMenu.setVisibility(View.GONE);
            return;
        }

        tvApprovalBanner.setVisibility(View.GONE);
        layoutKpis.setVisibility(View.VISIBLE);
        cardKpiOvertime.setVisibility(p.canViewAllDepartments() ? View.VISIBLE : View.GONE);
        layoutNavMenu.setVisibility(View.VISIBLE);
        btnNavAddEmployee.setVisibility(p.canWriteDepartmentData() ? View.VISIBLE : View.GONE);
    }

    private void loadKpis(@NonNull UserProfile p) {
        if (p.canViewAllDepartments()) {
            FirebaseManager.employeesRef().get().addOnSuccessListener(snap ->
                    tvKpiEmployees.setText(String.valueOf(snap.size())));

            FirebaseManager.overtimeLogsRef().get().addOnSuccessListener(otSnap -> {
                List<OvertimeLog> otLogs = ReportAndArchiveHelper.parseOvertimeDocs(otSnap.getDocuments());
                FirebaseManager.monthlyArchivesRef().get().addOnSuccessListener(archSnap -> {
                    List<MonthlyArchive> archives = ReportAndArchiveHelper.parseArchiveDocs(archSnap.getDocuments());
                    ReportAndArchiveHelper.ActiveMonthOvertime active =
                            ReportAndArchiveHelper.computeActiveMonthOvertime(otLogs, archives);
                    tvKpiOvertimeHours.setText(String.format(Locale.US, "%.1f", active.activeHours));

                    String uid = FirebaseManager.getAuth().getCurrentUser() != null
                            ? FirebaseManager.getAuth().getCurrentUser().getUid() : p.uid;
                    String uname = p.fullName != null ? p.fullName : "Admin";
                    FirebaseManager.completedProjectsRef().get().addOnSuccessListener(projSnap -> {
                        List<CompletedProject> projs = ReportAndArchiveHelper.parseProjectDocs(projSnap.getDocuments());
                        FirebaseManager.attendanceLogsRef().get().addOnSuccessListener(attSnap -> {
                            List<AttendanceLog> atts = ReportAndArchiveHelper.parseAttendanceDocs(attSnap.getDocuments());
                            ReportAndArchiveHelper.autoArchiveCompletedPastMonths(
                                    otLogs, projs, atts, archives, uid, uname);
                        });
                    });
                });
            });
        } else {
            FirebaseManager.employeesRef().whereEqualTo("department", p.department).get()
                    .addOnSuccessListener(snap -> tvKpiEmployees.setText(String.valueOf(snap.size())));
        }
    }
}
