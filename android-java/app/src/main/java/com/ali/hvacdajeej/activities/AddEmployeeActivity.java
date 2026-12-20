package com.ali.hvacdajeej.activities;

import android.os.Bundle;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.UserProfile;
import com.ali.hvacdajeej.utils.LocalePrefs;
import com.ali.hvacdajeej.utils.NotificationPrefsHelper;
import com.ali.hvacdajeej.utils.SessionHelper;
import com.google.firebase.firestore.FieldValue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class AddEmployeeActivity extends AppCompatActivity {

    private EditText etEmpNumber, etEmpName, etEmpPhone, etEmpJobTitle, etEmpBaseHours;
    private Spinner spinnerEmpDept;
    private Button btnSaveEmployee;
    private UserProfile currentProfile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        LocalePrefs.applySavedLocale(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_add_employee);

        etEmpNumber = findViewById(R.id.etEmpNumber);
        etEmpName = findViewById(R.id.etEmpName);
        etEmpPhone = findViewById(R.id.etEmpPhone);
        etEmpJobTitle = findViewById(R.id.etEmpJobTitle);
        etEmpBaseHours = findViewById(R.id.etEmpBaseHours);
        spinnerEmpDept = findViewById(R.id.spinnerEmpDept);
        btnSaveEmployee = findViewById(R.id.btnSaveEmployee);

        SessionHelper.loadCurrentProfile(new SessionHelper.ProfileCallback() {
            @Override
            public void onLoaded(@NonNull UserProfile profile) {
                currentProfile = profile;
                if (!profile.canWriteDepartmentData()) {
                    Toast.makeText(AddEmployeeActivity.this,
                            LocalePrefs.isArabic(AddEmployeeActivity.this)
                                    ? "صلاحية القراءة فقط للمدير الأعلى"
                                    : "Senior Manager account is read-only",
                            Toast.LENGTH_SHORT).show();
                    finish();
                    return;
                }
                setupDepartmentSpinner();
            }

            @Override
            public void onMissingOrError(@NonNull String reason) {
                finish();
            }
        });

        btnSaveEmployee.setOnClickListener(v -> saveEmployee());
    }

    private void setupDepartmentSpinner() {
        boolean isAr = LocalePrefs.isArabic(this);
        List<String> labels = new ArrayList<>();
        for (Department d : Department.values()) {
            labels.add(d.getLabel(isAr));
        }
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerEmpDept.setAdapter(adapter);

        if (!currentProfile.isAdmin()) {
            Department own = Department.fromId(currentProfile.department);
            spinnerEmpDept.setSelection(own.ordinal());
            spinnerEmpDept.setEnabled(false);
            spinnerEmpDept.setVisibility(View.VISIBLE);
        }
    }

    private void saveEmployee() {
        if (currentProfile == null || FirebaseManager.getAuth().getCurrentUser() == null) return;
        boolean isAr = LocalePrefs.isArabic(this);

        String empNumber = etEmpNumber.getText().toString().trim();
        String empName = etEmpName.getText().toString().trim();
        String phone = etEmpPhone.getText().toString().trim();
        String jobTitle = etEmpJobTitle.getText().toString().trim();
        String baseHoursStr = etEmpBaseHours.getText().toString().trim();

        if (!FirebaseManager.isValidEmployeeNumber(empNumber)) {
            Toast.makeText(this, isAr
                    ? "رقم الموظف غير صالح (أحرف إنجليزية أو أرقام أو - أو _ فقط)."
                    : "Invalid employee number (letters, numbers, -, _ only).", Toast.LENGTH_SHORT).show();
            return;
        }
        if (empName.length() < 2) {
            Toast.makeText(this, isAr ? "يرجى إدخال اسم الموظف." : "Enter employee name.", Toast.LENGTH_SHORT).show();
            return;
        }

        double baseHours = 8.0;
        try {
            baseHours = Double.parseDouble(baseHoursStr);
        } catch (NumberFormatException ignored) {}
        if (baseHours < 1 || baseHours > 24) baseHours = 8.0;

        String deptId = currentProfile.isAdmin()
                ? Department.values()[spinnerEmpDept.getSelectedItemPosition()].id
                : currentProfile.department;

        Map<String, Object> doc = new HashMap<>();
        doc.put("employeeNumber", empNumber);
        doc.put("name", empName);
        doc.put("phone", phone);
        doc.put("jobTitle", jobTitle);
        doc.put("department", deptId);
        doc.put("baseDailyHours", baseHours);
        doc.put("ownerUid", FirebaseManager.getAuth().getCurrentUser().getUid());
        doc.put("createdAt", FieldValue.serverTimestamp());
        doc.put("updatedAt", FieldValue.serverTimestamp());

        btnSaveEmployee.setEnabled(false);
        FirebaseManager.employeesRef().add(doc)
                .addOnSuccessListener(ref -> {
                    String actorUid = FirebaseManager.getAuth().getCurrentUser().getUid();
                    String actorName = currentProfile.fullName != null ? currentProfile.fullName : "HVAC";
                    NotificationPrefsHelper.sendActivityAlert(
                            "employee_added",
                            deptId,
                            "تمت إضافة فني جديد",
                            "New Technician Added",
                            actorName + " أضاف " + empName + " (#" + empNumber + ")",
                            actorName + " added " + empName + " (#" + empNumber + ")",
                            actorUid,
                            actorName,
                            "employees",
                            ref.getId()
                    );
                    Toast.makeText(this, isAr ? "تم حفظ الموظف بنجاح" : "Employee saved", Toast.LENGTH_SHORT).show();
                    finish();
                })
                .addOnFailureListener(e -> {
                    btnSaveEmployee.setEnabled(true);
                    Toast.makeText(this, e.getLocalizedMessage(), Toast.LENGTH_LONG).show();
                });
    }
}
