package com.ali.hvacdajeej.utils;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.google.firebase.firestore.FieldValue;

import java.util.HashMap;
import java.util.Map;

public final class NotificationPrefsHelper {

    public static final String KEY_ADMIN_BROADCASTS = "adminBroadcasts";
    public static final String KEY_PROJECT_COMPLETED = "projectCompletedAlerts";
    public static final String KEY_PROJECT_IN_PROGRESS = "projectInProgressAlerts";
    public static final String KEY_ATTENDANCE_PUNCH = "attendancePunchAlerts";
    public static final String KEY_OVERTIME_ALERTS = "overtimeAlerts";
    public static final String KEY_EMPLOYEE_ADDED = "employeeAddedAlerts";
    public static final String KEY_FORGOT_PROJECT = "forgotProjectReminder";
    public static final String KEY_FORGOT_ATTENDANCE = "forgotAttendanceReminder";
    public static final String KEY_PUSH_ENABLED = "pushEnabled";

    public static final String[] ALL_KEYS = new String[]{
            KEY_PUSH_ENABLED,
            KEY_ADMIN_BROADCASTS,
            KEY_FORGOT_PROJECT,
            KEY_FORGOT_ATTENDANCE,
            KEY_PROJECT_COMPLETED,
            KEY_PROJECT_IN_PROGRESS,
            KEY_ATTENDANCE_PUNCH,
            KEY_OVERTIME_ALERTS,
            KEY_EMPLOYEE_ADDED
    };

    public enum PunchReminderState {
        NONE,
        MISSING_CHECKIN,
        MISSING_CHECKOUT
    }

    private static final String CHANNEL_ID = "hvac_dajeej_alerts";

    private NotificationPrefsHelper() {
    }

    private static SharedPreferences getPrefs(@NonNull Context ctx, @Nullable String uid) {
        String key = (uid != null && !uid.isEmpty()) ? uid : "default";
        return ctx.getSharedPreferences("hvac_notif_prefs_" + key, Context.MODE_PRIVATE);
    }

    public static boolean isEnabled(@NonNull Context ctx, @Nullable String uid, @NonNull String key) {
        return getPrefs(ctx, uid).getBoolean(key, true);
    }

    public static void setEnabled(@NonNull Context ctx, @Nullable String uid, @NonNull String key, boolean enabled) {
        getPrefs(ctx, uid).edit().putBoolean(key, enabled).apply();
    }

    public static void setAll(@NonNull Context ctx, @Nullable String uid, boolean enabled) {
        SharedPreferences.Editor ed = getPrefs(ctx, uid).edit();
        for (String k : ALL_KEYS) {
            ed.putBoolean(k, enabled);
        }
        ed.apply();
    }

    public static boolean isAlertTypeEnabled(@NonNull Context ctx, @Nullable String uid, @Nullable String alertType) {
        if (alertType == null) return true;
        switch (alertType) {
            case "project_completed":
                return isEnabled(ctx, uid, KEY_PROJECT_COMPLETED);
            case "project_in_progress":
                return isEnabled(ctx, uid, KEY_PROJECT_IN_PROGRESS);
            case "attendance_punch":
                return isEnabled(ctx, uid, KEY_ATTENDANCE_PUNCH);
            case "overtime_logged":
                return isEnabled(ctx, uid, KEY_OVERTIME_ALERTS);
            case "employee_added":
                return isEnabled(ctx, uid, KEY_EMPLOYEE_ADDED);
            default:
                return true;
        }
    }

    public static void recordSelfPunch(@NonNull Context ctx, @Nullable String uid, @NonNull String punchType, @NonNull String dateStr) {
        if (uid == null || uid.isEmpty()) return;
        SharedPreferences sp = ctx.getSharedPreferences("hvac_self_punch_" + uid, Context.MODE_PRIVATE);
        SharedPreferences.Editor ed = sp.edit();
        if ("check_in".equals(punchType)) {
            ed.putBoolean("in_" + dateStr, true);
        } else if ("check_out".equals(punchType)) {
            ed.putBoolean("out_" + dateStr, true);
        }
        ed.apply();
    }

    @NonNull
    public static PunchReminderState getTodayPunchReminderState(@NonNull Context ctx, @Nullable String uid, @NonNull String dateStr) {
        if (uid == null || uid.isEmpty()) return PunchReminderState.MISSING_CHECKIN;
        SharedPreferences sp = ctx.getSharedPreferences("hvac_self_punch_" + uid, Context.MODE_PRIVATE);
        boolean hasIn = sp.getBoolean("in_" + dateStr, false);
        boolean hasOut = sp.getBoolean("out_" + dateStr, false);
        if (!hasIn) return PunchReminderState.MISSING_CHECKIN;
        if (!hasOut) return PunchReminderState.MISSING_CHECKOUT;
        return PunchReminderState.NONE;
    }

    public static void sendActivityAlert(
            @NonNull String alertType,
            @NonNull String department,
            @NonNull String titleAr,
            @NonNull String titleEn,
            @NonNull String bodyAr,
            @NonNull String bodyEn,
            @NonNull String actorUid,
            @NonNull String actorName,
            @NonNull String targetTab,
            @Nullable String relatedId
    ) {
        Map<String, Object> doc = new HashMap<>();
        doc.put("alertType", alertType);
        doc.put("department", department);
        doc.put("titleAr", titleAr);
        doc.put("titleEn", titleEn);
        doc.put("bodyAr", bodyAr);
        doc.put("bodyEn", bodyEn);
        doc.put("actorUid", actorUid);
        doc.put("actorName", actorName);
        doc.put("targetTab", targetTab);
        if (relatedId != null && !relatedId.isEmpty()) {
            doc.put("relatedId", relatedId);
        }
        doc.put("createdAt", FieldValue.serverTimestamp());

        FirebaseManager.activityAlertsRef().add(doc);
    }

    public static void showLocalNotification(@NonNull Context ctx, @Nullable String uid, int id, @NonNull String title, @NonNull String body) {
        if (!isEnabled(ctx, uid, KEY_PUSH_ENABLED)) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    ctx.getString(R.string.app_name),
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            nm.createNotificationChannel(channel);
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.hvac_logo)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);

        nm.notify(id, builder.build());
    }
}
