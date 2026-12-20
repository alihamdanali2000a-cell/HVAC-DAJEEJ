package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class Employee {
    public String id;
    public String employeeNumber;
    public String name;
    public String phone;
    public String jobTitle;
    public String department;
    public double baseDailyHours;
    public String ownerUid;
    public Timestamp createdAt;
    public Timestamp updatedAt;

    public Employee() {
    }
}
