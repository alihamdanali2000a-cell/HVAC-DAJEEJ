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
import com.ali.hvacdajeej.models.AttendanceLog;
import com.ali.hvacdajeej.models.Department;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class AttendanceAdapter extends RecyclerView.Adapter<AttendanceAdapter.ViewHolder> {

    public interface Listener {
        void onOpenMaps(AttendanceLog log);
        void onDelete(AttendanceLog log);
    }

    private final List<AttendanceLog> items = new ArrayList<>();
    private final boolean isArabic;
    private final boolean canWrite;
    private final Listener listener;

    public AttendanceAdapter(boolean isArabic, boolean canWrite, Listener listener) {
        this.isArabic = isArabic;
        this.canWrite = canWrite;
        this.listener = listener;
    }

    public void submitList(List<AttendanceLog> list) {
        items.clear();
        if (list != null) items.addAll(list);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_attendance, parent, false);
        return new ViewHolder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder h, int position) {
        AttendanceLog log = items.get(position);
        Department dept = Department.fromId(log.department);
        boolean isCheckIn = "check_in".equals(log.punchType);

        h.tvEmpName.setText(log.employeeName + " (#" + log.employeeNumber + ")");
        if (isCheckIn) {
            h.tvBadge.setText(isArabic ? "بصمة دخول" : "Check In");
            h.tvBadge.setBackgroundResource(R.drawable.bg_badge_green);
            h.tvBadge.setTextColor(ContextCompat.getColor(h.itemView.getContext(), R.color.success_green));
        } else {
            h.tvBadge.setText(isArabic ? "بصمة خروج" : "Check Out");
            h.tvBadge.setBackgroundResource(R.drawable.bg_badge_amber);
            h.tvBadge.setTextColor(ContextCompat.getColor(h.itemView.getContext(), R.color.warning_amber));
        }

        String area = isArabic ? log.areaAr : log.areaEn;
        String src = "gps".equals(log.locationSource) ? "GPS" : (isArabic ? "يدوي" : "Manual");
        h.tvDetails.setText(String.format(Locale.US,
                "%s • %s (%s)\n%s [%s] • (%.4f, %.4f)",
                dept.getLabel(isArabic),
                log.punchDate,
                log.punchTimeLabel,
                area,
                src,
                log.latitude,
                log.longitude));

        h.btnMaps.setOnClickListener(v -> {
            if (listener != null) listener.onOpenMaps(log);
        });

        h.btnDelete.setVisibility(canWrite ? View.VISIBLE : View.GONE);
        h.btnDelete.setOnClickListener(v -> {
            if (listener != null) listener.onDelete(log);
        });
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final TextView tvEmpName, tvBadge, tvDetails;
        final Button btnMaps, btnDelete;

        ViewHolder(@NonNull View v) {
            super(v);
            tvEmpName = v.findViewById(R.id.tvAttendanceEmpName);
            tvBadge = v.findViewById(R.id.tvAttendancePunchBadge);
            tvDetails = v.findViewById(R.id.tvAttendanceDetails);
            btnMaps = v.findViewById(R.id.btnOpenMaps);
            btnDelete = v.findViewById(R.id.btnDeleteAttendance);
        }
    }
}
