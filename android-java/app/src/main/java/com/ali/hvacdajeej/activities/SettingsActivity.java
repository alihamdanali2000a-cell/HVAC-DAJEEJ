package com.ali.hvacdajeej.activities;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.widget.SwitchCompat;
import androidx.core.content.ContextCompat;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.NotificationPrefsHelper;
import com.ali.hvacdajeej.utils.SessionHelper;
import com.google.firebase.auth.FirebaseUser;

public class SettingsActivity extends AppCompatActivity {

    private Button btnSettingsBack, btnSettingsSwitchLang, btnSettingsSignOut;
    private Button btnNotifsAllowAll, btnNotifsMuteAll;
    private TextView tvSettingsAccountInfo;
    private LinearLayout layoutManagerNotifSwitches;

    private SwitchCompat swPushEnabled, swAdminBroadcasts, swForgotProject, swForgotAttendance;
    private SwitchCompat swProjectCompleted, swProjectInProgress, swAttendancePunch, swOvertimeAlerts, swEmployeeAdded;

    private String uid = "default";
    private boolean bindingProgrammatically = false;

    private final ActivityResultLauncher<String> notifPermLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
                if (!granted) {
                    Toast.makeText(this,
                            LocalePrefs.isArabic(this)
                                    ? "تم رفض إذن إشعارات النظام؛ ستظل التنبيهات داخل التطبيق فعالة."
                                    : "System notification permission denied; in-app alerts remain active.",
                            Toast.LENGTH_SHORT).show();
                }
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_settings);

        FirebaseUser user = FirebaseManager.getAuth().getCurrentUser();
        if (user != null) uid = user.getUid();

        bindViews();
        loadSwitchStates();
        setupListeners();
        loadProfileInfo();
    }

    private void bindViews() {
        btnSettingsBack = findViewById(R.id.btnSettingsBack);
        btnSettingsSwitchLang = findViewById(R.id.btnSettingsSwitchLang);
        btnSettingsSignOut = findViewById(R.id.btnSettingsSignOut);
        btnNotifsAllowAll = findViewById(R.id.btnNotifsAllowAll);
        btnNotifsMuteAll = findViewById(R.id.btnNotifsMuteAll);
        tvSettingsAccountInfo = findViewById(R.id.tvSettingsAccountInfo);
        layoutManagerNotifSwitches = findViewById(R.id.layoutManagerNotifSwitches);

        swPushEnabled = findViewById(R.id.swPrefPushEnabled);
        swAdminBroadcasts = findViewById(R.id.swPrefAdminBroadcasts);
        swForgotProject = findViewById(R.id.swPrefForgotProject);
        swForgotAttendance = findViewById(R.id.swPrefForgotAttendance);

        swProjectCompleted = findViewById(R.id.swPrefProjectCompleted);
        swProjectInProgress = findViewById(R.id.swPrefProjectInProgress);
        swAttendancePunch = findViewById(R.id.swPrefAttendancePunch);
        swOvertimeAlerts = findViewById(R.id.swPrefOvertimeAlerts);
        swEmployeeAdded = findViewById(R.id.swPrefEmployeeAdded);
    }

    private void loadSwitchStates() {
        bindingProgrammatically = true;
        swPushEnabled.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_PUSH_ENABLED));
        swAdminBroadcasts.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_ADMIN_BROADCASTS));
        swForgotProject.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_FORGOT_PROJECT));
        swForgotAttendance.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_FORGOT_ATTENDANCE));
        swProjectCompleted.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_PROJECT_COMPLETED));
        swProjectInProgress.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_PROJECT_IN_PROGRESS));
        swAttendancePunch.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_ATTENDANCE_PUNCH));
        swOvertimeAlerts.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_OVERTIME_ALERTS));
        swEmployeeAdded.setChecked(NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_EMPLOYEE_ADDED));
        bindingProgrammatically = false;
    }

    private void setupListeners() {
        btnSettingsBack.setOnClickListener(v -> finish());

        btnSettingsSwitchLang.setOnClickListener(v -> {
            LocalePrefs.setLanguage(this, LocalePrefs.isArabic(this) ? "en" : "ar");
            Intent i = new Intent(this, MainDashboardActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
            finish();
        });

        btnSettingsSignOut.setOnClickListener(v -> {
            FirebaseManager.getAuth().signOut();
            Intent i = new Intent(this, AuthActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
            finish();
        });

        btnNotifsAllowAll.setOnClickListener(v -> {
            NotificationPrefsHelper.setAll(this, uid, true);
            loadSwitchStates();
            maybeRequestPushPermission();
        });

        btnNotifsMuteAll.setOnClickListener(v -> {
            NotificationPrefsHelper.setAll(this, uid, false);
            loadSwitchStates();
        });

        swPushEnabled.setOnCheckedChangeListener((buttonView, isChecked) -> {
            if (bindingProgrammatically) return;
            NotificationPrefsHelper.setEnabled(this, uid, NotificationPrefsHelper.KEY_PUSH_ENABLED, isChecked);
            if (isChecked) maybeRequestPushPermission();
        });

        bindSwitch(swAdminBroadcasts, NotificationPrefsHelper.KEY_ADMIN_BROADCASTS);
        bindSwitch(swForgotProject, NotificationPrefsHelper.KEY_FORGOT_PROJECT);
        bindSwitch(swForgotAttendance, NotificationPrefsHelper.KEY_FORGOT_ATTENDANCE);
        bindSwitch(swProjectCompleted, NotificationPrefsHelper.KEY_PROJECT_COMPLETED);
        bindSwitch(swProjectInProgress, NotificationPrefsHelper.KEY_PROJECT_IN_PROGRESS);
        bindSwitch(swAttendancePunch, NotificationPrefsHelper.KEY_ATTENDANCE_PUNCH);
        bindSwitch(swOvertimeAlerts, NotificationPrefsHelper.KEY_OVERTIME_ALERTS);
        bindSwitch(swEmployeeAdded, NotificationPrefsHelper.KEY_EMPLOYEE_ADDED);
    }

    private void bindSwitch(SwitchCompat sw, String key) {
        sw.setOnCheckedChangeListener((buttonView, isChecked) -> {
            if (bindingProgrammatically) return;
            NotificationPrefsHelper.setEnabled(this, uid, key, isChecked);
        });
    }

    private void maybeRequestPushPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
    }

    private void loadProfileInfo() {
        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile p) {
                boolean isAr = LocalePrefs.isArabic(SettingsActivity.this);
                String roleStr;
                if (p.isAdmin()) {
                    roleStr = isAr ? "الأدمن العام" : "Admin";
                } else if (p.isSeniorManager()) {
                    roleStr = isAr ? "مدير أعلى (جميع الأقسام)" : "Senior Manager";
                } else {
                    roleStr = Department.fromId(p.department).getLabel(isAr);
                }
                String contact = p.email != null && !p.email.isEmpty() ? p.email : (p.phone != null ? p.phone : "");
                tvSettingsAccountInfo.setText(
                        (p.fullName != null ? p.fullName : "HVAC Dajeej")
                                + "\n" + roleStr
                                + (!contact.isEmpty() ? "\n" + contact : "")
                );
                layoutManagerNotifSwitches.setVisibility(p.canViewAllDepartments() ? View.VISIBLE : View.GONE);
            }

            @Override
            public void onMissingOrError(@NonNull String reason) {
                finish();
            }
        });
    }
}
