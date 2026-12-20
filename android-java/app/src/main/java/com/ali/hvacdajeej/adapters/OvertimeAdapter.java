package com.ali.hvacdajeej.adapters;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.models.Department;
import com.ali.hvacdajeej.models.OvertimeLog;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class OvertimeAdapter extends RecyclerView.Adapter<OvertimeAdapter.ViewHolder> {

    public interface Listener {
        void onEdit(OvertimeLog log);
        void onDelete(OvertimeLog log);
    }

    private final List<OvertimeLog> items = new ArrayList<>();
    private final boolean isArabic;
    private final boolean canManageRecords;
    private final Listener listener;

    public OvertimeAdapter(boolean isArabic, boolean canManageRecords, Listener listener) {
        this.isArabic = isArabic;
        this.canManageRecords = canManageRecords;
        this.listener = listener;
    }

    public void submitList(List<OvertimeLog> list) {
        items.clear();
        if (list != null) items.addAll(list);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_overtime, parent, false);
        return new ViewHolder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder h, int position) {
        OvertimeLog log = items.get(position);
        Department dept = Department.fromId(log.department);

        h.tvEmpName.setText(log.employeeName + " (#" + log.employeeNumber + ")");
        h.tvDate.setText(log.workDate);

        String shiftLabel = localizeShift(log.shiftType);
        String notesPart = (log.notes != null && !log.notes.isEmpty()) ? "\n" + log.notes : "";

        if (isArabic) {
            h.tvDetails.setText(String.format(Locale.US,
                    "%s | أساسي: %.1f س | أوفر تايم: %.2f س | %s%s",
                    dept.getLabel(true), log.regularHours, log.overtimeHours, shiftLabel, notesPart));
        } else {
            h.tvDetails.setText(String.format(Locale.US,
                    "%s | Regular: %.1fh | Overtime: %.2fh | %s%s",
                    dept.getLabel(false), log.regularHours, log.overtimeHours, shiftLabel, notesPart));
        }

        h.btnEdit.setVisibility(canManageRecords ? View.VISIBLE : View.GONE);
        h.btnEdit.setOnClickListener(v -> {
            if (listener != null) listener.onEdit(log);
        });

        h.btnDelete.setVisibility(canManageRecords ? View.VISIBLE : View.GONE);
        h.btnDelete.setOnClickListener(v -> {
            if (listener != null) listener.onDelete(log);
        });
    }

    private String localizeShift(String shiftType) {
        if ("night".equals(shiftType)) return isArabic ? "ليلي" : "Night";
        if ("holiday".equals(shiftType)) return isArabic ? "عطلة" : "Holiday";
        return isArabic ? "عادي" : "Regular";
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final TextView tvEmpName, tvDate, tvDetails;
        final Button btnEdit, btnDelete;

        ViewHolder(@NonNull View v) {
            super(v);
            tvEmpName = v.findViewById(R.id.tvOvertimeEmpName);
            tvDate = v.findViewById(R.id.tvOvertimeDate);
            tvDetails = v.findViewById(R.id.tvOvertimeDetails);
            btnEdit = v.findViewById(R.id.btnEditOvertime);
            btnDelete = v.findViewById(R.id.btnDeleteOvertime);
        }
    }
}
