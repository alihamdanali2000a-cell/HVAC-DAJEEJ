package com.ali.hvacdajeej.adapters;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.RecyclerView;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.models.ActivityAlert;
import com.ali.hvacdajeej.models.Department;

import java.util.ArrayList;
import java.util.List;

public class ActivityAlertAdapter extends RecyclerView.Adapter<ActivityAlertAdapter.ViewHolder> {

    public interface Listener {
        void onDelete(ActivityAlert alert);
    }

    private final List<ActivityAlert> items = new ArrayList<>();
    private final boolean isArabic;
    private final boolean canDelete;
    private final Listener listener;

    public ActivityAlertAdapter(boolean isArabic, boolean canDelete, Listener listener) {
        this.isArabic = isArabic;
        this.canDelete = canDelete;
        this.listener = listener;
    }

    public void submitList(List<ActivityAlert> list) {
        items.clear();
        if (list != null) items.addAll(list);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_notification, parent, false);
        return new ViewHolder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder h, int position) {
        ActivityAlert a = items.get(position);
        h.tvTitle.setText(isArabic ? a.titleAr : a.titleEn);
        h.tvBody.setText(isArabic ? a.bodyAr : a.bodyEn);

        String badgeText;
        int bgRes = R.drawable.bg_badge_blue;
        int colorRes = R.color.brand_primary;

        if ("project_in_progress".equals(a.alertType)) {
            badgeText = isArabic ? "قيد العمل" : "In Progress";
            bgRes = R.drawable.bg_badge_amber;
            colorRes = R.color.warning_amber;
        } else if ("project_completed".equals(a.alertType)) {
            badgeText = isArabic ? "جاهز" : "Completed";
            bgRes = R.drawable.bg_badge_green;
            colorRes = R.color.success_green;
        } else if ("attendance_punch".equals(a.alertType)) {
            badgeText = isArabic ? "بصمة GPS" : "GPS Punch";
        } else if ("overtime_logged".equals(a.alertType)) {
            badgeText = isArabic ? "أوفر تايم" : "Overtime";
        } else {
            badgeText = isArabic ? "موظف" : "Employee";
        }

        h.tvPriority.setText(badgeText);
        h.tvPriority.setBackgroundResource(bgRes);
        h.tvPriority.setTextColor(ContextCompat.getColor(h.itemView.getContext(), colorRes));

        String deptLabel = Department.fromId(a.department).getLabel(isArabic);
        h.tvMeta.setText(deptLabel + " • " + (a.actorName != null ? a.actorName : ""));

        h.btnDelete.setVisibility(canDelete ? View.VISIBLE : View.GONE);
        h.btnDelete.setOnClickListener(v -> {
            if (listener != null) listener.onDelete(a);
        });
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final TextView tvTitle, tvPriority, tvBody, tvMeta;
        final Button btnDelete;

        ViewHolder(@NonNull View v) {
            super(v);
            tvTitle = v.findViewById(R.id.tvNotifTitle);
            tvPriority = v.findViewById(R.id.tvNotifPriority);
            tvBody = v.findViewById(R.id.tvNotifBody);
            tvMeta = v.findViewById(R.id.tvNotifMeta);
            btnDelete = v.findViewById(R.id.btnDeleteNotif);
        }
    }
}
