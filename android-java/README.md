# HVAC Dajeej — Android Java + XML Export (`com.ali.hvacdajeej`)

This directory contains the complete **Android Studio (Java + XML `res/layout/`)** project for **HVAC Dajeej**, sharing the same Firebase Auth & Firestore backend as the web portal.

## Firebase Setup in Android Studio

1. Open the `android-java/` folder in **Android Studio**.
2. Go to **Firebase Console** -> Project **`gen-lang-client-0005098307`**.
3. Click **Add App -> Android** and enter package name:
   `com.ali.hvacdajeej`
4. Download `google-services.json` and place it at:
   `android-java/app/google-services.json`
5. Note that `FirebaseManager.java` automatically targets the provisioned Firestore database:
   `ai-studio-76acc81c-bb7f-4173-9422-efdf5605f25d`

## Included Features
- **Auth (`AuthActivity.java` / `activity_auth.xml`)**: Top company logo (`@drawable/hvac_logo`) followed by Email / Kuwait Phone (`+965`) login & registration, Biometric (`BiometricPrompt`) unlock, Email verification / Admin activation code verification, Forgot Password, and Senior Manager Admin-Approval gate.
- **Dashboard (`MainDashboardActivity.java`)**: Role & department isolation (`maintenance`, `installations`, `ventilation`, `cooling`), Senior Manager cross-department read-only view once approved, and Admin full access.
- **Employees & Search (`EmployeesActivity.java`, `AddEmployeeActivity.java`)**: Search by employee name or number with total overtime hours, overtime days, attendance days, and completed projects.
- **Overtime (`OvertimeActivity.java`)**: Per-day overtime tracking allowing any positive number of hours.
- **Completed Projects (`ProjectsActivity.java`)**: Employee contract tracking across Kuwait areas.
- **Kuwait GPS Attendance (`AttendanceGpsActivity.java`, `KuwaitGpsHelper.java`)**: Live GPS check-in/out using `FusedLocationProviderClient`, automatic matching across 28 Kuwait areas + `Geocoder`, manual fallback, and Google Maps links.
- **Admin Notifications & Approvals (`NotificationsActivity.java`)**: Admin-only announcements, activation code generation, and Senior Manager approval/rejection.
