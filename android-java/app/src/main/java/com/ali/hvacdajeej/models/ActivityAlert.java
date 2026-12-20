package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class ActivityAlert {
    public String id;
    public String alertType;
    public String department;
    public String titleAr;
    public String titleEn;
    public String bodyAr;
    public String bodyEn;
    public String actorUid;
    public String actorName;
    public String targetTab;
    public String relatedId;
    public Timestamp createdAt;

    public ActivityAlert() {
    }
}
