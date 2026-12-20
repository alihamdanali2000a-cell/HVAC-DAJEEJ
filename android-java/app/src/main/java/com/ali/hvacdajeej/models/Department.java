package com.ali.hvacdajeej.models;

import androidx.annotation.NonNull;

public enum Department {
    MAINTENANCE("maintenance", "MNT", "قسم الصيانة", "Maintenance Dept"),
    INSTALLATIONS("installations", "INS", "قسم التركيبات", "Installations Dept"),
    VENTILATION("ventilation", "VNT", "قسم التهوية", "Ventilation Dept"),
    COOLING("cooling", "CLG", "قسم التبريد", "Cooling Dept");

    public final String id;
    public final String code;
    public final String labelAr;
    public final String labelEn;

    Department(String id, String code, String labelAr, String labelEn) {
        this.id = id;
        this.code = code;
        this.labelAr = labelAr;
        this.labelEn = labelEn;
    }

    public String getLabel(boolean isArabic) {
        return isArabic ? labelAr : labelEn;
    }

    @NonNull
    public static Department fromId(String id) {
        if (id != null) {
            for (Department d : values()) {
                if (d.id.equals(id)) {
                    return d;
                }
            }
        }
        return MAINTENANCE;
    }
}
