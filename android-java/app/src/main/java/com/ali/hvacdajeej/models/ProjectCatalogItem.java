package com.ali.hvacdajeej.models;

import com.google.firebase.Timestamp;

public class ProjectCatalogItem {
    public String id;
    public String contractName;
    public String contractNumber;
    public String department; // "all" or department id
    public String locationArea;
    public String notes;
    public String createdByUid;
    public String createdByName;
    public Timestamp createdAt;
    public Timestamp updatedAt;

    public ProjectCatalogItem() {
    }
}
