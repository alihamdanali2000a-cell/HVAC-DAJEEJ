package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class CompletedProject {
    public String id;
    public String employeeId;
    public String employeeNumber;
    public String employeeName;
    public List<Map<String, Object>> technicians = new ArrayList<>();
    public String durationLabel;
    public String contractName;
    public String contractNumber;
    public String department;
    public String locationArea;
    public Double latitude;
    public Double longitude;
    public Double accuracyMeters;
    public String locationSource;
    public String completionDate;
    public String projectStatus;
    public String projectMasterId;
    public String visitTimeLabel;
    public String notes;
    public String loggedByUid;
    public Timestamp createdAt;

    public CompletedProject() {
    }

    public boolean isInProgress() {
        return "in_progress".equals(projectStatus);
    }

    public String formatTechniciansList() {
        if (technicians != null && !technicians.isEmpty()) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < technicians.size(); i++) {
                Map<String, Object> t = technicians.get(i);
                Object name = t.get("employeeName");
                Object num = t.get("employeeNumber");
                if (i > 0) sb.append(" ، ");
                sb.append(name != null ? name : "").append(" (#").append(num != null ? num : "").append(")");
            }
            return sb.toString();
        }
        return (employeeName != null ? employeeName : "") + " (#" + (employeeNumber != null ? employeeNumber : "") + ")";
    }
}
