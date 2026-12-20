package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class ActivationCode {
    public String id;
    public String code;
    public String department;
    public boolean active;
    public String createdByUid;
    public Timestamp createdAt;

    public ActivationCode() {
    }
}
