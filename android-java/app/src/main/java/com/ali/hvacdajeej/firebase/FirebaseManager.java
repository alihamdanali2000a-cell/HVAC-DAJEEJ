package com.ali.hvacdajeej.firebase;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.google.firebase.FirebaseApp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.CollectionReference;
import com.google.firebase.firestore.FirebaseFirestore;

import java.util.regex.Pattern;

public final class FirebaseManager {

    public static final String FIREBASE_PROJECT_ID = "gen-lang-client-0005098307";
    public static final String FIRESTORE_DATABASE_ID = "ai-studio-76acc81c-bb7f-4173-9422-efdf5605f25d";
    public static final String ADMIN_BOOTSTRAP_EMAIL = "alihamdanali2000a@gmail.com";

    private static final Pattern KUWAIT_LOCAL_PHONE = Pattern.compile("^[24569]\\d{7}$");
    private static final Pattern EMPLOYEE_NUM_PATTERN = Pattern.compile("^[a-zA-Z0-9_\\-]+$");

    private FirebaseManager() {
    }

    public static FirebaseAuth getAuth() {
        return FirebaseAuth.getInstance();
    }

    public static FirebaseFirestore getDb() {
        return FirebaseFirestore.getInstance(FirebaseApp.getInstance(), FIRESTORE_DATABASE_ID);
    }

    public static CollectionReference usersRef() {
        return getDb().collection("users");
    }

    public static CollectionReference adminsRef() {
        return getDb().collection("admins");
    }

    public static CollectionReference activationCodesRef() {
        return getDb().collection("activationCodes");
    }

    public static CollectionReference notificationsRef() {
        return getDb().collection("notifications");
    }

    public static CollectionReference employeesRef() {
        return getDb().collection("employees");
    }

    public static CollectionReference overtimeLogsRef() {
        return getDb().collection("overtimeLogs");
    }

    public static CollectionReference completedProjectsRef() {
        return getDb().collection("completedProjects");
    }

    public static CollectionReference projectCatalogRef() {
        return getDb().collection("projectCatalog");
    }

    public static CollectionReference attendanceLogsRef() {
        return getDb().collection("attendanceLogs");
    }

    public static CollectionReference activityAlertsRef() {
        return getDb().collection("activityAlerts");
    }

    public static CollectionReference monthlyArchivesRef() {
        return getDb().collection("monthlyArchives");
    }

    public static boolean isBootstrapAdmin(@Nullable FirebaseUser user) {
        if (user == null || user.getEmail() == null) return false;
        return ADMIN_BOOTSTRAP_EMAIL.equalsIgnoreCase(user.getEmail().trim()) && user.isEmailVerified();
    }

    public static boolean isValidEmployeeNumber(@NonNull String employeeNumber) {
        String trimmed = employeeNumber.trim();
        return !trimmed.isEmpty() && trimmed.length() <= 40 && EMPLOYEE_NUM_PATTERN.matcher(trimmed).matches();
    }

    public static final class KuwaitPhoneResult {
        public final boolean valid;
        public final String e164;
        public final String authEmail;

        public KuwaitPhoneResult(boolean valid, String e164, String authEmail) {
            this.valid = valid;
            this.e164 = e164;
            this.authEmail = authEmail;
        }
    }

    @NonNull
    public static KuwaitPhoneResult normalizeKuwaitPhone(@Nullable String raw) {
        if (raw == null) return new KuwaitPhoneResult(false, "", "");
        String cleaned = raw.replaceAll("[\\s\\-()]", "");
        String digits = cleaned;
        if (digits.startsWith("+965")) {
            digits = digits.substring(4);
        } else if (digits.startsWith("00965")) {
            digits = digits.substring(5);
        } else if (digits.startsWith("965") && digits.length() == 11) {
            digits = digits.substring(3);
        }

        boolean valid = KUWAIT_LOCAL_PHONE.matcher(digits).matches();
        return new KuwaitPhoneResult(
                valid,
                valid ? "+965" + digits : "",
                valid ? "kw965" + digits + "@phone.hvacdajeej.kw" : ""
        );
    }
}
