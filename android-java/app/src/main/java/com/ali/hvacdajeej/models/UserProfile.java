package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class UserProfile {
    public String uid;
    public String fullName;
    public String email;
    public String phone;
    public String department;
    public String role; // "supervisor", "senior_manager", "admin"
    public String approvalStatus; // "approved", "pending", "rejected"
    public Timestamp createdAt;

    public UserProfile() {
    }

    public boolean isAdmin() {
        return "admin".equals(role);
    }

    public boolean isSeniorManager() {
        return "senior_manager".equals(role);
    }

    public boolean isApproved() {
        return approvalStatus == null || "approved".equals(approvalStatus);
    }

    public boolean isPendingApproval() {
        return "senior_manager".equals(role) && "pending".equals(approvalStatus);
    }

    public boolean isRejectedApproval() {
        return "senior_manager".equals(role) && "rejected".equals(approvalStatus);
    }

    public boolean canViewAllDepartments() {
        return isAdmin() || (isSeniorManager() && isApproved());
    }

    public boolean canWriteDepartmentData() {
        return "supervisor".equals(role) && isApproved();
    }
}
