package com.ali.hvacdajeej.utils;

import android.content.Context;
import android.location.Address;
import android.location.Geocoder;

import androidx.annotation.NonNull;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

public final class KuwaitGpsHelper {

    public static final class KuwaitArea {
        public final String id;
        public final String ar;
        public final String en;
        public final double lat;
        public final double lng;

        public KuwaitArea(String id, String ar, String en, double lat, double lng) {
            this.id = id;
            this.ar = ar;
            this.en = en;
            this.lat = lat;
            this.lng = lng;
        }

        public String getLabel(boolean isArabic) {
            return isArabic ? ar : en;
        }
    }

    public static final class ResolvedArea {
        public final String areaAr;
        public final String areaEn;
        public final double distanceKm;
        public final boolean insideKuwait;

        public ResolvedArea(String areaAr, String areaEn, double distanceKm, boolean insideKuwait) {
            this.areaAr = areaAr;
            this.areaEn = areaEn;
            this.distanceKm = distanceKm;
            this.insideKuwait = insideKuwait;
        }
    }

    public static final List<KuwaitArea> KUWAIT_AREAS = Arrays.asList(
            new KuwaitArea("dajeej", "الضجيج - الفروانية", "Al Dajeej - Farwaniya", 29.2611, 47.9497),
            new KuwaitArea("farwaniya", "الفروانية", "Farwaniya", 29.2775, 47.9586),
            new KuwaitArea("khaitan", "خيطان", "Khaitan", 29.2889, 47.9711),
            new KuwaitArea("al_rai", "الري الصناعية", "Al Rai Industrial", 29.3136, 47.9456),
            new KuwaitArea("shuwaikh", "الشويخ الصناعية", "Shuwaikh Industrial", 29.3361, 47.9344),
            new KuwaitArea("ardiya", "العارضية الصناعية", "Ardiya Industrial", 29.2978, 47.9036),
            new KuwaitArea("jleeb", "جليب الشيوخ", "Jleeb Al-Shuyoukh", 29.2708, 47.9219),
            new KuwaitArea("kuwait_city", "مدينة الكويت", "Kuwait City", 29.3759, 47.9774),
            new KuwaitArea("sharq", "شرق - العاصمة", "Sharq - Capital", 29.3831, 47.9897),
            new KuwaitArea("hawalli", "حولي", "Hawalli", 29.3328, 48.0286),
            new KuwaitArea("salmiya", "السالمية", "Salmiya", 29.3339, 48.0761),
            new KuwaitArea("jabriya", "الجابرية", "Jabriya", 29.3189, 48.0239),
            new KuwaitArea("mishref", "مشرف", "Mishref", 29.2797, 48.0594),
            new KuwaitArea("bayan", "بيان", "Bayan", 29.3025, 48.0467),
            new KuwaitArea("sabah_al_salem", "صباح السالم", "Sabah Al-Salem", 29.2533, 48.0628),
            new KuwaitArea("mubarak_al_kabeer", "مبارك الكبير", "Mubarak Al-Kabeer", 29.2119, 48.0706),
            new KuwaitArea("qurain", "القرين", "Al-Qurain", 29.1981, 48.0631),
            new KuwaitArea("mahboula", "المهبولة", "Mahboula", 29.1458, 48.1303),
            new KuwaitArea("mangaf", "المنقف", "Mangaf", 29.0972, 48.1306),
            new KuwaitArea("fahaheel", "الفحيحيل", "Fahaheel", 29.0825, 48.1303),
            new KuwaitArea("ahmadi", "الأحمدي", "Al Ahmadi", 29.0769, 48.0839),
            new KuwaitArea("shuaiba", "الشعيبة الصناعية", "Shuaiba Industrial", 29.0358, 48.1486),
            new KuwaitArea("mina_abdullah", "ميناء عبدالله", "Mina Abdullah", 29.0014, 48.1517),
            new KuwaitArea("jahra", "الجهراء", "Al Jahra", 29.3375, 47.6581),
            new KuwaitArea("sulaibiya", "الصليبية الصناعية", "Sulaibiya Industrial", 29.2894, 47.8264),
            new KuwaitArea("amghara", "أمغرة الصناعية", "Amghara Industrial", 29.3106, 47.7436),
            new KuwaitArea("subhan", "صبحان الصناعية", "Subhan Industrial", 29.2392, 47.9978),
            new KuwaitArea("wafra", "الوفرة", "Al Wafra", 28.6003, 48.0833)
    );

    private KuwaitGpsHelper() {
    }

    public static double haversineKm(double lat1, double lon1, double lat2, double lon2) {
        final double R = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
    }

    @NonNull
    public static ResolvedArea matchNearestKuwaitArea(double lat, double lng) {
        boolean inKuwaitBounds = lat >= 28.45 && lat <= 30.15 && lng >= 46.45 && lng <= 48.65;
        KuwaitArea closest = KUWAIT_AREAS.get(0);
        double minDist = haversineKm(lat, lng, closest.lat, closest.lng);

        for (int i = 1; i < KUWAIT_AREAS.size(); i++) {
            KuwaitArea candidate = KUWAIT_AREAS.get(i);
            double dist = haversineKm(lat, lng, candidate.lat, candidate.lng);
            if (dist < minDist) {
                minDist = dist;
                closest = candidate;
            }
        }

        if (!inKuwaitBounds) {
            String coords = String.format(Locale.US, "%.4f, %.4f", lat, lng);
            return new ResolvedArea(
                    "خارج نطاق الكويت (" + coords + ")",
                    "Outside Kuwait (" + coords + ")",
                    minDist,
                    false
            );
        }

        return new ResolvedArea(closest.ar, closest.en, minDist, true);
    }

    @NonNull
    public static ResolvedArea resolveKuwaitAreaSync(@NonNull Context context, double lat, double lng) {
        ResolvedArea fallback = matchNearestKuwaitArea(lat, lng);
        if (!fallback.insideKuwait) {
            return fallback;
        }
        try {
            Geocoder arGeo = new Geocoder(context, new Locale("ar", "KW"));
            Geocoder enGeo = new Geocoder(context, Locale.ENGLISH);
            List<Address> arList = arGeo.getFromLocation(lat, lng, 1);
            List<Address> enList = enGeo.getFromLocation(lat, lng, 1);
            if (arList != null && !arList.isEmpty() && enList != null && !enList.isEmpty()) {
                String arPart = pickAddressPart(arList.get(0));
                String enPart = pickAddressPart(enList.get(0));
                if (arPart != null && !arPart.isEmpty() && enPart != null && !enPart.isEmpty()) {
                    return new ResolvedArea(
                            truncate(arPart, 120),
                            truncate(enPart, 120),
                            fallback.distanceKm,
                            true
                    );
                }
            }
        } catch (Exception ignored) {
            // Deterministic fallback to Kuwait district coordinates
        }
        return fallback;
    }

    private static String pickAddressPart(Address address) {
        if (address.getSubLocality() != null && !address.getSubLocality().isEmpty()) return address.getSubLocality();
        if (address.getLocality() != null && !address.getLocality().isEmpty()) return address.getLocality();
        if (address.getSubAdminArea() != null && !address.getSubAdminArea().isEmpty()) return address.getSubAdminArea();
        return address.getAdminArea();
    }

    private static String truncate(String s, int maxLen) {
        return s.length() <= maxLen ? s : s.substring(0, maxLen);
    }
}
