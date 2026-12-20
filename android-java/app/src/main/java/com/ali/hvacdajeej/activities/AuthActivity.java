package com.ali.hvacdajeej.activities;

import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;

public class AuthActivity extends AppCompatActivity {

    private boolean isSignUpMode = false;
    private boolean usePhoneMethod = false;

    private Button btnToggleLang, btnModeSignIn, btnModeSignUp, btnSubmitAuth, btnForgotPassword;
    private Button btnBiometricUnlock, btnVerifyCode, btnResendVerification;
    private RadioGroup rgLoginMethod, rgSignupRole;
    private RadioButton rbMethodEmail, rbMethodPhone, rbRoleSupervisor, rbRoleSeniorManager;
    private LinearLayout cardBiometric, cardAuthForm, layoutSignUpFields, cardActivation;
    private Spinner spinnerDepartment;
    private EditText etFullName, etEmail, etPhone, etPassword, etActivationCode;
    private CheckBox cbRememberMe;
    private TextView tvAuthError, tvSavedAccountHint, tvActivationHint;
    private ProgressBar progressAuth;

    private String pendingFullName = "";
    private String pendingDepartment = Department.MAINTENANCE.id;
    private String pendingRole = "supervisor";
    private String pendingIdentifier = "";
    private String pendingPassword = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_auth);

        bindViews();
        setupDepartmentSpinner();
        setupListeners();
        setupBiometricCard();

        FirebaseUser current = FirebaseManager.getAuth().getCurrentUser();
        if (current != null) {
            checkProfileAndNavigate(current);
        }
    }

    private void bindViews() {
        btnToggleLang = findViewById(R.id.btnToggleLang);
        btnModeSignIn = findViewById(R.id.btnModeSignIn);
        btnModeSignUp = findViewById(R.id.btnModeSignUp);
        btnSubmitAuth = findViewById(R.id.btnSubmitAuth);
        btnForgotPassword = findViewById(R.id.btnForgotPassword);
        btnBiometricUnlock = findViewById(R.id.btnBiometricUnlock);
        btnVerifyCode = findViewById(R.id.btnVerifyCode);
        btnResendVerification = findViewById(R.id.btnResendVerification);

        rgLoginMethod = findViewById(R.id.rgLoginMethod);
        rgSignupRole = findViewById(R.id.rgSignupRole);
        rbMethodEmail = findViewById(R.id.rbMethodEmail);
        rbMethodPhone = findViewById(R.id.rbMethodPhone);
        rbRoleSupervisor = findViewById(R.id.rbRoleSupervisor);
        rbRoleSeniorManager = findViewById(R.id.rbRoleSeniorManager);

        cardBiometric = findViewById(R.id.cardBiometric);
        cardAuthForm = findViewById(R.id.cardAuthForm);
        layoutSignUpFields = findViewById(R.id.layoutSignUpFields);
        cardActivation = findViewById(R.id.cardActivation);

        spinnerDepartment = findViewById(R.id.spinnerDepartment);
        etFullName = findViewById(R.id.etFullName);
        etEmail = findViewById(R.id.etEmail);
        etPhone = findViewById(R.id.etPhone);
        etPassword = findViewById(R.id.etPassword);
        etActivationCode = findViewById(R.id.etActivationCode);
        cbRememberMe = findViewById(R.id.cbRememberMe);

        tvAuthError = findViewById(R.id.tvAuthError);
        tvSavedAccountHint = findViewById(R.id.tvSavedAccountHint);
        tvActivationHint = findViewById(R.id.tvActivationHint);
        progressAuth = findViewById(R.id.progressAuth);
    }

    private void setupDepartmentSpinner() {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String> labels = new ArrayList<>();
        for (Department d : Department.values()) {
            labels.add(d.getLabel(isAr));
        }
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerDepartment.setAdapter(adapter);
    }

    private void setupListeners() {
        btnToggleLang.setOnClickListener(v -> {
            String next = LocalePrefs.isArabic(this) ? "en" : "ar";
            LocalePrefs.setLanguage(this, next);
            recreate();
        });

        btnModeSignIn.setOnClickListener(v -> switchMode(false));
        btnModeSignUp.setOnClickListener(v -> switchMode(true));

        rgLoginMethod.setOnCheckedChangeListener((group, checkedId) -> {
            usePhoneMethod = checkedId == R.id.rbMethodPhone;
            etEmail.setVisibility(usePhoneMethod ? View.GONE : View.VISIBLE);
            etPhone.setVisibility(usePhoneMethod ? View.VISIBLE : View.GONE);
        });

        rgSignupRole.setOnCheckedChangeListener((group, checkedId) -> {
            boolean isSenior = checkedId == R.id.rbRoleSeniorManager;
            spinnerDepartment.setVisibility(isSenior ? View.GONE : View.VISIBLE);
        });

        btnSubmitAuth.setOnClickListener(v -> handleAuthSubmit());
        btnForgotPassword.setOnClickListener(v -> showForgotPasswordDialog());
        btnVerifyCode.setOnClickListener(v -> handleVerifyActivation());
        btnResendVerification.setOnClickListener(v -> resendEmailVerification());
        btnBiometricUnlock.setOnClickListener(v -> triggerBiometricUnlock());
    }

    private void setupBiometricCard() {
        if (LocalePrefs.isBiometricEnabled(this)) {
            cardBiometric.setVisibility(View.VISIBLE);
            boolean isAr = LocalePrefs.isArabic(this);
            String savedId = LocalePrefs.getSavedIdentifier(this);
            tvSavedAccountHint.setText(isAr
                    ? "الحساب المحفوظ: " + savedId
                    : "Saved account: " + savedId);
        } else {
            cardBiometric.setVisibility(View.GONE);
        }
    }

    private void switchMode(boolean signUp) {
        isSignUpMode = signUp;
        layoutSignUpFields.setVisibility(signUp ? View.VISIBLE : View.GONE);
        btnForgotPassword.setVisibility(signUp ? View.GONE : View.VISIBLE);
        btnSubmitAuth.setText(signUp ? R.string.create_account : R.string.sign_in);
        clearError();
    }

    private void handleAuthSubmit() {
        clearError();
        boolean isAr = LocalePrefs.isArabic(this);
        String password = etPassword.getText().toString();
        if (password.length() < 6) {
            showError(isAr ? "كلمة المرور يجب أن تكون 6 أحرف على الأقل." : "Password must be at least 6 characters.");
            return;
        }

        String rawIdentifier;
        String authEmail;
        String phoneE164 = "";

        if (usePhoneMethod) {
            rawIdentifier = etPhone.getText().toString().trim();
            FirebaseManager.KuwaitPhoneResult res = FirebaseManager.normalizeKuwaitPhone(rawIdentifier);
            if (!res.valid) {
                showError(isAr
                        ? "أدخل رقم هاتف كويتي صحيح (+965 متبوعاً بـ 8 أرقام)."
                        : "Enter a valid Kuwait phone number (+965 followed by 8 digits).");
                return;
            }
            authEmail = res.authEmail;
            phoneE164 = res.e164;
        } else {
            rawIdentifier = etEmail.getText().toString().trim().toLowerCase();
            if (rawIdentifier.isEmpty() || !rawIdentifier.contains("@")) {
                showError(isAr ? "يرجى إدخال بريد إلكتروني صحيح." : "Please enter a valid email address.");
                return;
            }
            authEmail = rawIdentifier;
        }

        if (!isSignUpMode) {
            setLoading(true);
            FirebaseManager.getAuth().signInWithEmailAndPassword(authEmail, password)
                    .addOnSuccessListener(result -> {
                        if (cbRememberMe.isChecked()) {
                            LocalePrefs.saveLoginCredentials(this, rawIdentifier, password,
                                    usePhoneMethod ? "phone" : "email", true);
                        }
                        if (result.getUser() != null) {
                            checkProfileAndNavigate(result.getUser());
                        }
                    })
                    .addOnFailureListener(e -> {
                        setLoading(false);
                        showError(e.getLocalizedMessage() != null ? e.getLocalizedMessage() : "Login failed.");
                    });
            return;
        }

        // Sign Up Flow
        String fullName = etFullName.getText().toString().trim();
        if (fullName.length() < 2) {
            showError(isAr ? "يرجى إدخال الاسم الكامل." : "Please enter your full name.");
            return;
        }

        String selectedRole = rbRoleSeniorManager.isChecked() ? "senior_manager" : "supervisor";
        Department selectedDept = Department.values()[spinnerDepartment.getSelectedItemPosition()];
        pendingFullName = fullName;
        pendingDepartment = selectedDept.id;
        pendingRole = selectedRole;
        pendingIdentifier = rawIdentifier;
        pendingPassword = password;
        final String finalPhone = phoneE164;
        final String finalEmail = usePhoneMethod ? "" : rawIdentifier;

        setLoading(true);
        FirebaseManager.getAuth().createUserWithEmailAndPassword(authEmail, password)
                .addOnSuccessListener(result -> {
                    FirebaseUser newUser = result.getUser();
                    if (newUser == null) {
                        setLoading(false);
                        return;
                    }
                    boolean bootstrapAdmin = FirebaseManager.ADMIN_BOOTSTRAP_EMAIL.equalsIgnoreCase(authEmail);
                    if (!usePhoneMethod && !bootstrapAdmin) {
                        newUser.sendEmailVerification();
                        setLoading(false);
                        showActivationCard(isAr
                                ? "تم إرسال رابط التحقق إلى بريدك الإلكتروني. اضغط على الرابط ثم اضغط زر التحقق، أو أدخل كود التفعيل من الأدمن."
                                : "Verification link sent to your email. Click the link then tap Check Email Verified, or enter an Admin activation code.");
                        return;
                    }
                    createUserProfileDocument(newUser, fullName, finalEmail, finalPhone, selectedDept.id, selectedRole);
                })
                .addOnFailureListener(e -> {
                    setLoading(false);
                    showError(e.getLocalizedMessage() != null ? e.getLocalizedMessage() : "Signup failed.");
                });
    }

    private void showActivationCard(String hint) {
        cardAuthForm.setVisibility(View.GONE);
        cardActivation.setVisibility(View.VISIBLE);
        tvActivationHint.setText(hint);
    }

    private void resendEmailVerification() {
        FirebaseUser user = FirebaseManager.getAuth().getCurrentUser();
        if (user == null) return;
        user.sendEmailVerification()
                .addOnSuccessListener(unused -> Toast.makeText(this,
                        LocalePrefs.isArabic(this) ? "تم إعادة إرسال رابط التحقق" : "Verification email resent",
                        Toast.LENGTH_SHORT).show())
                .addOnFailureListener(e -> showError(e.getLocalizedMessage()));
    }

    private void handleVerifyActivation() {
        FirebaseUser user = FirebaseManager.getAuth().getCurrentUser();
        if (user == null) return;
        clearError();
        setLoading(true);
        String code = etActivationCode.getText().toString().trim().toUpperCase();

        user.reload().addOnCompleteListener(task -> {
            if (user.isEmailVerified()) {
                createUserProfileDocument(user, pendingFullName, pendingIdentifier, "", pendingDepartment, pendingRole);
                return;
            }
            if (code.isEmpty()) {
                setLoading(false);
                showError(LocalePrefs.isArabic(this)
                        ? "لم يتم تأكيد البريد الإلكتروني بعد. افتح الرابط في بريدك أو أدخل كود التفعيل."
                        : "Email not verified yet. Open the inbox link or enter an Admin activation code.");
                return;
            }
            FirebaseManager.activationCodesRef().document(code).get()
                    .addOnSuccessListener(doc -> {
                        if (doc.exists() && Boolean.TRUE.equals(doc.getBoolean("active"))) {
                            String dept = doc.getString("department");
                            if (dept != null) pendingDepartment = dept;
                            createUserProfileDocument(user, pendingFullName, pendingIdentifier, "", pendingDepartment, pendingRole);
                        } else {
                            setLoading(false);
                            showError(LocalePrefs.isArabic(this) ? "كود التفعيل غير صالح." : "Invalid activation code.");
                        }
                    })
                    .addOnFailureListener(e -> {
                        setLoading(false);
                        showError(e.getLocalizedMessage());
                    });
        });
    }

    private void createUserProfileDocument(
            @NonNull FirebaseUser user,
            String fullName,
            String email,
            String phone,
            String department,
            String role
    ) {
        boolean isBootstrapAdmin = FirebaseManager.isBootstrapAdmin(user);
        String finalRole = isBootstrapAdmin ? "admin" : role;
        String approvalStatus = "senior_manager".equals(finalRole) ? "pending" : "approved";

        Map<String, Object> profile = new HashMap<>();
        profile.put("uid", user.getUid());
        profile.put("fullName", fullName);
        profile.put("email", email);
        profile.put("phone", phone);
        profile.put("department", department);
        profile.put("role", finalRole);
        profile.put("approvalStatus", approvalStatus);
        profile.put("createdAt", FieldValue.serverTimestamp());

        FirebaseManager.usersRef().document(user.getUid()).set(profile)
                .addOnSuccessListener(unused -> {
                    if (cbRememberMe.isChecked() && !pendingIdentifier.isEmpty() && !pendingPassword.isEmpty()) {
                        LocalePrefs.saveLoginCredentials(this, pendingIdentifier, pendingPassword,
                                usePhoneMethod ? "phone" : "email", true);
                    }
                    setLoading(false);
                    openDashboard();
                })
                .addOnFailureListener(e -> {
                    setLoading(false);
                    showError(e.getLocalizedMessage());
                });
    }

    private void checkProfileAndNavigate(@NonNull FirebaseUser user) {
        setLoading(true);
        FirebaseManager.usersRef().document(user.getUid()).get()
                .addOnSuccessListener((DocumentSnapshot doc) -> {
                    setLoading(false);
                    if (doc.exists()) {
                        openDashboard();
                    } else if (FirebaseManager.isBootstrapAdmin(user)) {
                        createUserProfileDocument(user, "Admin", user.getEmail() != null ? user.getEmail() : "",
                                "", Department.MAINTENANCE.id, "admin");
                    } else {
                        showActivationCard(LocalePrefs.isArabic(this)
                                ? "يرجى إتمام التحقق من الحساب."
                                : "Please complete account verification.");
                    }
                })
                .addOnFailureListener(e -> {
                    setLoading(false);
                    showError(e.getLocalizedMessage());
                });
    }

    private void triggerBiometricUnlock() {
        BiometricManager bm = BiometricManager.from(this);
        if (bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) != BiometricManager.BIOMETRIC_SUCCESS) {
            showError(LocalePrefs.isArabic(this)
                    ? "المصادقة البيومترية غير متوفرة على هذا الجهاز."
                    : "Biometric authentication is not available on this device.");
            return;
        }
        Executor executor = ContextCompat.getMainExecutor(this);
        BiometricPrompt prompt = new BiometricPrompt(this, executor, new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                super.onAuthenticationSucceeded(result);
                String id = LocalePrefs.getSavedIdentifier(AuthActivity.this);
                String pass = LocalePrefs.getSavedPassword(AuthActivity.this);
                String method = LocalePrefs.getSavedMethod(AuthActivity.this);
                String authEmail = "phone".equals(method)
                        ? FirebaseManager.normalizeKuwaitPhone(id).authEmail
                        : id;
                setLoading(true);
                FirebaseManager.getAuth().signInWithEmailAndPassword(authEmail, pass)
                        .addOnSuccessListener(authResult -> {
                            if (authResult.getUser() != null) {
                                checkProfileAndNavigate(authResult.getUser());
                            }
                        })
                        .addOnFailureListener(e -> {
                            setLoading(false);
                            showError(e.getLocalizedMessage());
                        });
            }
        });
        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(getString(R.string.biometric_unlock))
                .setNegativeButtonText(getString(android.R.string.cancel))
                .build();
        prompt.authenticate(info);
    }

    private void showForgotPasswordDialog() {
        boolean isAr = LocalePrefs.isArabic(this);
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        input.setHint(getString(R.string.email_hint));

        new AlertDialog.Builder(this)
                .setTitle(R.string.forgot_password)
                .setView(input)
                .setPositiveButton(isAr ? "إرسال رابط الاستعادة" : "Send Reset Email", (dialog, which) -> {
                    String email = input.getText().toString().trim().toLowerCase();
                    if (email.isEmpty()) return;
                    FirebaseManager.getAuth().sendPasswordResetEmail(email)
                            .addOnSuccessListener(unused -> Toast.makeText(this,
                                    isAr ? "تم إرسال رابط استعادة كلمة المرور لبريدك" : "Password reset email sent",
                                    Toast.LENGTH_LONG).show())
                            .addOnFailureListener(e -> Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show());
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    private void openDashboard() {
        startActivity(new Intent(this, MainDashboardActivity.class));
        finish();
    }

    private void setLoading(boolean loading) {
        progressAuth.setVisibility(loading ? View.VISIBLE : View.GONE);
        btnSubmitAuth.setEnabled(!loading);
    }

    private void showError(String msg) {
        tvAuthError.setText(msg);
        tvAuthError.setVisibility(View.VISIBLE);
    }

    private void clearError() {
        tvAuthError.setVisibility(View.GONE);
    }
}
