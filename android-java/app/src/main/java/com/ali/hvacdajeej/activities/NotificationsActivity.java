package com.ali.hvacdajeej.activities;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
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
import com.ali.hvacdajeej.adapters.ActivityAlertAdapter;
import com.ali.hvacdajeej.adapters.NotificationAdapter;
import com.ali.hvacdajeej.adapters.SeniorManagerRequestAdapter;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.ActivityAlert;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.NotificationMessage;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.NotificationPrefsHelper;
import com.ali.hvacdajeej.utils.SessionHelper;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;

import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class NotificationsActivity extends AppCompatActivity {

    private LinearLayout layoutAdminPanel, cardSmartReminders, cardActivityAlerts;
    private EditText etNotifTitle, etNotifBody;
    private Spinner spinnerNotifTarget, spinnerNotifPriority, spinnerCodeDept;
    private Button btnNotificationsBack, btnOpenNotifSettings, btnSendNotification, btnGenerateActivationCode;
    private TextView tvGeneratedCodeResult, tvReminderOpenProject, tvReminderMissingPunch;
    private RecyclerView rvManagerRequests, rvNotifications, rvActivityAlerts;

    private UserProfile currentProfile;
    private NotificationAdapter notifAdapter;
    private ActivityAlertAdapter alertAdapter;
    private SeniorManagerRequestAdapter managerAdapter;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_notifications);

        btnNotificationsBack = findViewById(R.id.btnNotificationsBack);
        btnOpenNotifSettings = findViewById(R.id.btnOpenNotifSettings);
        cardSmartReminders = findViewById(R.id.cardSmartReminders);
        tvReminderOpenProject = findViewById(R.id.tvReminderOpenProject);
        tvReminderMissingPunch = findViewById(R.id.tvReminderMissingPunch);
        cardActivityAlerts = findViewById(R.id.cardActivityAlerts);
        rvActivityAlerts = findViewById(R.id.rvActivityAlerts);

        layoutAdminPanel = findViewById(R.id.layoutAdminPanel);
        etNotifTitle = findViewById(R.id.etNotifTitle);
        etNotifBody = findViewById(R.id.etNotifBody);
        spinnerNotifTarget = findViewById(R.id.spinnerNotifTarget);
        spinnerNotifPriority = findViewById(R.id.spinnerNotifPriority);
        spinnerCodeDept = findViewById(R.id.spinnerCodeDept);
        btnSendNotification = findViewById(R.id.btnSendNotification);
        btnGenerateActivationCode = findViewById(R.id.btnGenerateActivationCode);
        tvGeneratedCodeResult = findViewById(R.id.tvGeneratedCodeResult);
        rvManagerRequests = findViewById(R.id.rvManagerRequests);
        rvNotifications = findViewById(R.id.rvNotifications);

        rvManagerRequests.setLayoutManager(new LinearLayoutManager(this));
        rvNotifications.setLayoutManager(new LinearLayoutManager(this));
        rvActivityAlerts.setLayoutManager(new LinearLayoutManager(this));

        btnNotificationsBack.setOnClickListener(v -> finish());
        btnOpenNotifSettings.setOnClickListener(v -> startActivity(new Intent(this, SettingsActivity.class)));
        tvReminderOpenProject.setOnClickListener(v -> startActivity(new Intent(this, ProjectsActivity.class)));
        tvReminderMissingPunch.setOnClickListener(v -> startActivity(new Intent(this, AttendanceGpsActivity.class)));

        setupAdminSpinners();
        btnSendNotification.setOnClickListener(v -> sendNotification());
        btnGenerateActivationCode.setOnClickListener(v -> generateActivationCode());
    }

    @Override
    protected void onResume() {
        super.onResume();
        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                layoutAdminPanel.setVisibility(profile.isAdmin() ? View.VISIBLE : View.GONE);

                notifAdapter = new NotificationAdapter(
                        LocalePrefs.isArabic(NotificationsActivity.this),
                        profile.isAdmin(),
                        msg -> FirebaseManager.notificationsRef().document(msg.id).delete()
                                .addOnSuccessListener(unused -> loadNotifications())
                );
                rvNotifications.setAdapter(notifAdapter);

                boolean canSeeAlerts = profile.canViewAllDepartments();
                cardActivityAlerts.setVisibility(canSeeAlerts ? View.VISIBLE : View.GONE);
                if (canSeeAlerts) {
                    alertAdapter = new ActivityAlertAdapter(
                            LocalePrefs.isArabic(NotificationsActivity.this),
                            true,
                            alert -> FirebaseManager.activityAlertsRef().document(alert.id).delete()
                                    .addOnSuccessListener(unused -> loadActivityAlerts())
                    );
                    rvActivityAlerts.setAdapter(alertAdapter);
                    loadActivityAlerts();
                }

                if (profile.isAdmin()) {
                    managerAdapter = new SeniorManagerRequestAdapter(new SeniorManagerRequestAdapter.ActionListener() {
                        @Override
                        public void onApprove(UserProfile user) {
                            updateSeniorManagerStatus(user.uid, "approved");
                        }

                        @Override
                        public void onReject(UserProfile user) {
                            updateSeniorManagerStatus(user.uid, "rejected");
                        }
                    });
                    rvManagerRequests.setAdapter(managerAdapter);
                    loadPendingSeniorManagers();
                }

                loadSmartReminders();
                loadNotifications();
            }

            @Override
            public void onMissingOrError(@NonNull String reason) {
                finish();
            }
        });
    }

    private void setupAdminSpinners() {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String> targets = new ArrayList<>();
        targets.add(getString(R.string.all_departments));
        List<String> depts = new ArrayList<>();
        for (Department d : Department.values()) {
            targets.add(d.getLabel(isAr));
            depts.add(d.getLabel(isAr));
        }

        ArrayAdapter<String> targetAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, targets);
        targetAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerNotifTarget.setAdapter(targetAdapter);

        ArrayAdapter<String> deptAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, depts);
        deptAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerCodeDept.setAdapter(deptAdapter);

        String[] priorities = isAr ? new String[]{"عادي", "عاجل"} : new String[]{"Normal", "Urgent"};
        ArrayAdapter<String> prioAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, priorities);
        prioAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerNotifPriority.setAdapter(prioAdapter);
    }

    private void loadPendingSeniorManagers() {
        FirebaseManager.usersRef().whereEqualTo("role", "senior_manager").get()
                .addOnSuccessListener(snap -> {
                    List<UserProfile> list = new ArrayList<>();
                    for (DocumentSnapshot d : snap.getDocuments()) {
                        UserProfile u = new UserProfile();
                        u.uid = d.getId();
                        u.fullName = d.getString("fullName");
                        u.email = d.getString("email");
                        u.phone = d.getString("phone");
                        u.approvalStatus = d.getString("approvalStatus");
                        list.add(u);
                    }
                    managerAdapter.submitList(list);
                });
    }

    private void updateSeniorManagerStatus(String uid, String status) {
        FirebaseManager.usersRef().document(uid).update("approvalStatus", status)
                .addOnSuccessListener(unused -> {
                    loadPendingSeniorManagers();
                    Toast.makeText(this, status, Toast.LENGTH_SHORT).show();
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
    }

    private void sendNotification() {
        if (!currentProfile.isAdmin() || FirebaseManager.getAuth().getCurrentUser() == null) return;
        String title = etNotifTitle.getText().toString().trim();
        String body = etNotifBody.getText().toString().trim();
        if (title.length() < 2 || body.length() < 2) return;

        int targetPos = spinnerNotifTarget.getSelectedItemPosition();
        String targetDept = targetPos == 0 ? "all" : Department.values()[targetPos - 1].id;
        String priority = spinnerNotifPriority.getSelectedItemPosition() == 1 ? "urgent" : "normal";

        Map<String, Object> doc = new HashMap<>();
        doc.put("title", title);
        doc.put("body", body);
        doc.put("targetDepartment", targetDept);
        doc.put("priority", priority);
        doc.put("senderUid", FirebaseManager.getAuth().getCurrentUser().getUid());
        doc.put("senderName", currentProfile.fullName != null ? currentProfile.fullName : "Admin");
        doc.put("createdAt", FieldValue.serverTimestamp());

        FirebaseManager.notificationsRef().add(doc)
                .addOnSuccessListener(ref -> {
                    etNotifTitle.setText("");
                    etNotifBody.setText("");
                    loadNotifications();
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
    }

    private void generateActivationCode() {
        if (!currentProfile.isAdmin() || FirebaseManager.getAuth().getCurrentUser() == null) return;
        String chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        SecureRandom random = new SecureRandom();
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 6; i++) {
            sb.append(chars.charAt(random.nextInt(chars.length())));
        }
        String code = sb.toString();
        String deptId = Department.values()[spinnerCodeDept.getSelectedItemPosition()].id;

        Map<String, Object> doc = new HashMap<>();
        doc.put("code", code);
        doc.put("department", deptId);
        doc.put("active", true);
        doc.put("createdByUid", FirebaseManager.getAuth().getCurrentUser().getUid());
        doc.put("createdAt", FieldValue.serverTimestamp());

        FirebaseManager.activationCodesRef().document(code).set(doc)
                .addOnSuccessListener(unused -> {
                    tvGeneratedCodeResult.setText(code);
                    tvGeneratedCodeResult.setVisibility(View.VISIBLE);
                })
                .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
    }

    private void loadSmartReminders() {
        String uid = FirebaseManager.getAuth().getCurrentUser() != null
                ? FirebaseManager.getAuth().getCurrentUser().getUid()
                : "default";
        boolean isAr = LocalePrefs.isArabic(this);
        boolean checkOpenProjects = NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_FORGOT_PROJECT);
        boolean checkPunch = NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_FORGOT_ATTENDANCE);

        tvReminderOpenProject.setVisibility(View.GONE);
        tvReminderMissingPunch.setVisibility(View.GONE);

        if (checkPunch) {
            String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
            NotificationPrefsHelper.PunchReminderState state =
                    NotificationPrefsHelper.getTodayPunchReminderState(this, uid, today);
            if (state == NotificationPrefsHelper.PunchReminderState.MISSING_CHECKIN) {
                tvReminderMissingPunch.setVisibility(View.VISIBLE);
                tvReminderMissingPunch.setText(isAr
                        ? "• تنبيه البصمة: لم يتم تسجيل بصمة دخول اليوم — اضغط لفتح البصمة GPS"
                        : "• Attendance Reminder: No Check-In punch recorded today — tap to open GPS Punch");
            } else if (state == NotificationPrefsHelper.PunchReminderState.MISSING_CHECKOUT) {
                tvReminderMissingPunch.setVisibility(View.VISIBLE);
                tvReminderMissingPunch.setText(isAr
                        ? "• تنبيه البصمة: تم تسجيل الدخول ولم تسجل بصمة خروج اليوم — اضغط هنا"
                        : "• Attendance Reminder: Check-In recorded without Check-Out today — tap here");
            }
        }
        updateSmartRemindersCardVisibility();

        if (checkOpenProjects) {
            (currentProfile.canViewAllDepartments()
                    ? FirebaseManager.completedProjectsRef().get()
                    : FirebaseManager.completedProjectsRef().whereEqualTo("department", currentProfile.department).get())
                    .addOnSuccessListener(snap -> {
                        int openCount = 0;
                        for (DocumentSnapshot d : snap.getDocuments()) {
                            if ("in_progress".equals(d.getString("projectStatus"))) {
                                openCount++;
                            }
                        }
                        if (openCount > 0) {
                            tvReminderOpenProject.setVisibility(View.VISIBLE);
                            tvReminderOpenProject.setText(isAr
                                    ? "• مشروع شغال لم يُغلق: يوجد " + openCount + " مشروع بحالة قيد العمل — اضغط للمراجعة"
                                    : "• Open In-Progress Project: " + openCount + " project(s) still marked In Progress — tap to review");
                        }
                        updateSmartRemindersCardVisibility();
                    });
        }
    }

    private void updateSmartRemindersCardVisibility() {
        boolean anyVisible = tvReminderOpenProject.getVisibility() == View.VISIBLE
                || tvReminderMissingPunch.getVisibility() == View.VISIBLE;
        cardSmartReminders.setVisibility(anyVisible ? View.VISIBLE : View.GONE);
    }

    private void loadActivityAlerts() {
        String uid = FirebaseManager.getAuth().getCurrentUser() != null
                ? FirebaseManager.getAuth().getCurrentUser().getUid()
                : "default";
        FirebaseManager.activityAlertsRef().get()
                .addOnSuccessListener(snap -> {
                    List<ActivityAlert> list = new ArrayList<>();
                    for (DocumentSnapshot d : snap.getDocuments()) {
                        String type = d.getString("alertType");
                        if (!NotificationPrefsHelper.isAlertTypeEnabled(this, uid, type)) {
                            continue;
                        }
                        ActivityAlert a = new ActivityAlert();
                        a.id = d.getId();
                        a.alertType = type;
                        a.department = d.getString("department");
                        a.titleAr = d.getString("titleAr");
                        a.titleEn = d.getString("titleEn");
                        a.bodyAr = d.getString("bodyAr");
                        a.bodyEn = d.getString("bodyEn");
                        a.actorUid = d.getString("actorUid");
                        a.actorName = d.getString("actorName");
                        a.targetTab = d.getString("targetTab");
                        a.relatedId = d.getString("relatedId");
                        a.createdAt = d.getTimestamp("createdAt");
                        list.add(a);
                    }
                    alertAdapter.submitList(list);
                });
    }

    private void loadNotifications() {
        String uid = FirebaseManager.getAuth().getCurrentUser() != null
                ? FirebaseManager.getAuth().getCurrentUser().getUid()
                : "default";
        if (!NotificationPrefsHelper.isEnabled(this, uid, NotificationPrefsHelper.KEY_ADMIN_BROADCASTS)) {
            notifAdapter.submitList(new ArrayList<>());
            return;
        }
        FirebaseManager.notificationsRef().get()
                .addOnSuccessListener(snap -> {
                    List<NotificationMessage> list = new ArrayList<>();
                    for (DocumentSnapshot d : snap.getDocuments()) {
                        String target = d.getString("targetDepartment");
                        if (!currentProfile.canViewAllDepartments()
                                && !"all".equals(target)
                                && !currentProfile.department.equals(target)) {
                            continue;
                        }
                        NotificationMessage m = new NotificationMessage();
                        m.id = d.getId();
                        m.title = d.getString("title");
                        m.body = d.getString("body");
                        m.targetDepartment = target;
                        m.priority = d.getString("priority");
                        m.senderName = d.getString("senderName");
                        list.add(m);
                    }
                    notifAdapter.submitList(list);
                });
    }
}
