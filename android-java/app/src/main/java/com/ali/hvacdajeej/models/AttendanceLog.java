package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class AttendanceLog {
    public String id;
    public String employeeId;
    public String employeeNumber;
    public String employeeName;
    public String department;
    public String punchType; // "check_in" | "check_out"
    public String punchDate;
    public String punchTimeLabel;
    public double latitude;
    public double longitude;
    public double accuracyMeters;
    public String areaAr;
    public String areaEn;
    public String locationSource; // "gps" | "manual"
    public String loggedByUid;
    public Timestamp createdAt;

    public AttendanceLog() {
    }
}
