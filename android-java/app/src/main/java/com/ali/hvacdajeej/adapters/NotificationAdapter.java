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
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.NotificationMessage;

import java.util.ArrayList;
import java.util.List;

public class NotificationAdapter extends RecyclerView.Adapter<NotificationAdapter.ViewHolder> {

    public interface DeleteListener {
        void onDelete(NotificationMessage msg);
    }

    private final List<NotificationMessage> items = new ArrayList<>();
    private final boolean isArabic;
    private final boolean isAdmin;
    private final DeleteListener listener;

    public NotificationAdapter(boolean isArabic, boolean isAdmin, DeleteListener listener) {
        this.isArabic = isArabic;
        this.isAdmin = isAdmin;
        this.listener = listener;
    }

    public void submitList(List<NotificationMessage> list) {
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
        NotificationMessage msg = items.get(position);
        h.tvTitle.setText(msg.title);
        h.tvBody.setText(msg.body);

        boolean urgent = "urgent".equals(msg.priority);
        if (urgent) {
            h.tvPriority.setText(isArabic ? "عاجل" : "URGENT");
            h.tvPriority.setBackgroundResource(R.drawable.bg_badge_red);
            h.tvPriority.setTextColor(ContextCompat.getColor(h.itemView.getContext(), R.color.danger_red));
        } else {
            h.tvPriority.setText(isArabic ? "عادي" : "Normal");
            h.tvPriority.setBackgroundResource(R.drawable.bg_badge_blue);
            h.tvPriority.setTextColor(ContextCompat.getColor(h.itemView.getContext(), R.color.brand_primary));
        }

        String target = "all".equals(msg.targetDepartment)
                ? (isArabic ? "جميع الأقسام" : "All Departments")
                : Department.fromId(msg.targetDepartment).getLabel(isArabic);
        h.tvMeta.setText(target + " • " + (msg.senderName != null ? msg.senderName : "Admin"));

        h.btnDelete.setVisibility(isAdmin ? View.VISIBLE : View.GONE);
        h.btnDelete.setOnClickListener(v -> {
            if (listener != null) listener.onDelete(msg);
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
