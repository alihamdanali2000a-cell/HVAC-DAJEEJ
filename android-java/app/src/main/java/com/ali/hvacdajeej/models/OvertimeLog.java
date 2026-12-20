package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class OvertimeLog {
    public String id;
    public String employeeId;
    public String employeeNumber;
    public String employeeName;
    public String department;
    public String workDate;
    public double regularHours;
    public double overtimeHours;
    public String shiftType; // "regular", "night", "holiday"
    public String notes;
    public String loggedByUid;
    public Timestamp createdAt;
    public long createdAtMillis;

    public OvertimeLog() {
    }
}
