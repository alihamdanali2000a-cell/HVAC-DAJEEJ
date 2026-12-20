package com.ali.hvacdajeej.utils;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.os.LocaleListCompat;

public final class LocalePrefs {

    private static final String PREF_NAME = "hvac_dajeej_prefs";
    private static final String KEY_LANG = "app_lang";
    private static final String KEY_REMEMBER = "remember_login";
    private static final String KEY_SAVED_IDENTIFIER = "saved_identifier";
    private static final String KEY_SAVED_PASSWORD = "saved_password";
    private static final String KEY_SAVED_METHOD = "saved_method";
    private static final String KEY_BIOMETRIC_ENABLED = "biometric_enabled";

    private LocalePrefs() {
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    }

    public static boolean isArabic(@NonNull Context ctx) {
        return "ar".equals(getLanguage(ctx));
    }

    @NonNull
    public static String getLanguage(@NonNull Context ctx) {
        return prefs(ctx).getString(KEY_LANG, "ar");
    }

    public static void setLanguage(@NonNull Context ctx, @NonNull String lang) {
        prefs(ctx).edit().putString(KEY_LANG, lang).apply();
        applyLocale(lang);
    }

    public static void applySavedLocale(@NonNull Context ctx) {
        applyLocale(getLanguage(ctx));
    }

    public static void applyLocale(@NonNull String lang) {
        LocaleListCompat locales = LocaleListCompat.forLanguageTags(lang);
        AppCompatDelegate.setApplicationLocales(locales);
    }

    public static void saveLoginCredentials(
            @NonNull Context ctx,
            @NonNull String identifier,
            @NonNull String password,
            @NonNull String method,
            boolean biometricEnabled
    ) {
        prefs(ctx).edit()
                .putBoolean(KEY_REMEMBER, true)
                .putString(KEY_SAVED_IDENTIFIER, identifier)
                .putString(KEY_SAVED_PASSWORD, password)
                .putString(KEY_SAVED_METHOD, method)
                .putBoolean(KEY_BIOMETRIC_ENABLED, biometricEnabled)
                .apply();
    }

    public static void clearSavedCredentials(@NonNull Context ctx) {
        prefs(ctx).edit()
                .putBoolean(KEY_REMEMBER, false)
                .remove(KEY_SAVED_IDENTIFIER)
                .remove(KEY_SAVED_PASSWORD)
                .remove(KEY_SAVED_METHOD)
                .putBoolean(KEY_BIOMETRIC_ENABLED, false)
                .apply();
    }

    public static boolean hasSavedCredentials(@NonNull Context ctx) {
        return prefs(ctx).getBoolean(KEY_REMEMBER, false)
                && !getSavedIdentifier(ctx).isEmpty()
                && !getSavedPassword(ctx).isEmpty();
    }

    public static boolean isBiometricEnabled(@NonNull Context ctx) {
        return prefs(ctx).getBoolean(KEY_BIOMETRIC_ENABLED, false) && hasSavedCredentials(ctx);
    }

    @NonNull
    public static String getSavedIdentifier(@NonNull Context ctx) {
        return prefs(ctx).getString(KEY_SAVED_IDENTIFIER, "");
    }

    @NonNull
    public static String getSavedPassword(@NonNull Context ctx) {
        return prefs(ctx).getString(KEY_SAVED_PASSWORD, "");
    }

    @NonNull
    public static String getSavedMethod(@NonNull Context ctx) {
        return prefs(ctx).getString(KEY_SAVED_METHOD, "email");
    }
}
