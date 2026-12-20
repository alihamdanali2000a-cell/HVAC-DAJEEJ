package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class NotificationMessage {
    public String id;
    public String title;
    public String body;
    public String targetDepartment;
    public String priority; // "normal" | "urgent"
    public String senderUid;
    public String senderName;
    public Timestamp createdAt;

    public NotificationMessage() {
    }
}
