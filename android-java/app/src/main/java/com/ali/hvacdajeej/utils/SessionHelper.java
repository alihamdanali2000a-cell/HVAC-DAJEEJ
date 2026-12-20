package com.ali.hvacdajeej.utils;

import androidx.annotation.NonNull;

import com.ali.hvacdajeej.firebase.FirebaseManager;
import com.ali.hvacdajeej.models.UserProfile;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.DocumentSnapshot;

public final class SessionHelper {

    public interface ProfileCallback {
        void onLoaded(@NonNull UserProfile profile);
        void onMissingOrError(@NonNull String reason);
    }

    private SessionHelper() {
    }

    public static void loadCurrentProfile(@NonNull ProfileCallback callback) {
        FirebaseUser user = FirebaseManager.getAuth().getCurrentUser();
        if (user == null) {
            callback.onMissingOrError("Not signed in");
            return;
        }
        FirebaseManager.usersRef().document(user.getUid()).get()
                .addOnSuccessListener(doc -> {
                    UserProfile profile = fromDocument(doc, user);
                    if (profile == null) {
                        callback.onMissingOrError("Profile not found");
                    } else {
                        callback.onLoaded(profile);
                    }
                })
                .addOnFailureListener(e -> callback.onMissingOrError(
                        e.getLocalizedMessage() != null ? e.getLocalizedMessage() : "Error loading profile"
                ));
    }

    public static UserProfile fromDocument(@NonNull DocumentSnapshot doc, @NonNull FirebaseUser user) {
        if (!doc.exists()) return null;
        UserProfile p = new UserProfile();
        p.uid = doc.getId();
        p.fullName = doc.getString("fullName");
        p.email = doc.getString("email");
        p.phone = doc.getString("phone");
        p.department = doc.getString("department");
        p.role = doc.getString("role");
        p.approvalStatus = doc.getString("approvalStatus");
        p.createdAt = doc.getTimestamp("createdAt");
        if (FirebaseManager.isBootstrapAdmin(user)) {
            p.role = "admin";
            p.approvalStatus = "approved";
        }
        return p;
    }
}
