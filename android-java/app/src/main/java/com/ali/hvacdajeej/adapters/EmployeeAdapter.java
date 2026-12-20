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
import com.ali.hvacdajeej.models.Employee;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class EmployeeAdapter extends RecyclerView.Adapter<EmployeeAdapter.ViewHolder> {

    public static class EmployeeTotals {
        public double overtimeHours;
        public int overtimeDays;
        public int attendanceDays;
        public int projectsCount;
    }

    public interface Listener {
        void onSelectEmployee(Employee emp);
        void onOpenCategory(Employee emp, String category);
        void onEditEmployee(Employee emp);
        void onDeleteEmployee(Employee emp);
    }

    private final List<Employee> items = new ArrayList<>();
    private final Map<String, EmployeeTotals> totalsMap = new HashMap<>();
    private final boolean isArabic;
    private final boolean canManageRecords;
    private final boolean canViewWorkDetails;
    private final Listener listener;

    public EmployeeAdapter(boolean isArabic, boolean canManageRecords, boolean canViewWorkDetails, Listener listener) {
        this.isArabic = isArabic;
        this.canManageRecords = canManageRecords;
        this.canViewWorkDetails = canViewWorkDetails;
        this.listener = listener;
    }

    public void submitData(List<Employee> list, Map<String, EmployeeTotals> totals) {
        items.clear();
        if (list != null) items.addAll(list);
        totalsMap.clear();
        if (totals != null) totalsMap.putAll(totals);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_employee, parent, false);
        return new ViewHolder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder h, int position) {
        Employee emp = items.get(position);
        Department dept = Department.fromId(emp.department);
        EmployeeTotals t = totalsMap.get(emp.id);

        h.tvName.setText(emp.name);
        h.tvNumber.setText("#" + emp.employeeNumber);

        String job = emp.jobTitle != null && !emp.jobTitle.isEmpty() ? emp.jobTitle : (isArabic ? "فني تكييف" : "HVAC Tech");
        String phone = emp.phone != null && !emp.phone.isEmpty() ? " • " + emp.phone : "";
        h.tvMeta.setText(dept.getLabel(isArabic) + " • " + job + phone);

        double ot = t != null ? t.overtimeHours : 0.0;
        int otDays = t != null ? t.overtimeDays : 0;
        int attDays = t != null ? t.attendanceDays : 0;
        int proj = t != null ? t.projectsCount : 0;

        if (!canViewWorkDetails) {
            h.tvTotals.setText(isArabic
                    ? String.format(Locale.US, "المشاريع المنجزة: %d", proj)
                    : String.format(Locale.US, "Completed Projects: %d", proj));
        } else if (isArabic) {
            h.tvTotals.setText(String.format(Locale.US,
                    "الأوفر تايم: %.1f س (%d يوم) | أيام البصمة: %d | المشاريع: %d",
                    ot, otDays, attDays, proj));
        } else {
            h.tvTotals.setText(String.format(Locale.US,
                    "OT: %.1fh (%d days) | Attendance Days: %d | Projects: %d",
                    ot, otDays, attDays, proj));
        }

        h.btnCatProjects.setText((isArabic ? "المشاريع (" : "Projects (") + proj + ")");
        h.btnCatProjects.setOnClickListener(v -> {
            if (listener != null) listener.onOpenCategory(emp, "projects");
        });

        h.btnCatOvertime.setVisibility(canViewWorkDetails ? View.VISIBLE : View.GONE);
        h.btnCatOvertime.setText(String.format(Locale.US, isArabic ? "أوفر تايم (%.1f)" : "OT (%.1f)", ot));
        h.btnCatOvertime.setOnClickListener(v -> {
            if (listener != null) listener.onOpenCategory(emp, "overtime");
        });

        h.btnCatAttendance.setVisibility(canViewWorkDetails ? View.VISIBLE : View.GONE);
        h.btnCatAttendance.setText((isArabic ? "البصمات (" : "Punches (") + attDays + ")");
        h.btnCatAttendance.setOnClickListener(v -> {
            if (listener != null) listener.onOpenCategory(emp, "attendance");
        });

        h.itemView.setOnClickListener(v -> {
            if (listener != null) listener.onSelectEmployee(emp);
        });

        h.btnEdit.setVisibility(canManageRecords ? View.VISIBLE : View.GONE);
        h.btnEdit.setOnClickListener(v -> {
            if (listener != null) listener.onEditEmployee(emp);
        });

        h.btnDelete.setVisibility(canManageRecords ? View.VISIBLE : View.GONE);
        h.btnDelete.setOnClickListener(v -> {
            if (listener != null) listener.onDeleteEmployee(emp);
        });
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final TextView tvName, tvNumber, tvMeta, tvTotals;
        final Button btnCatProjects, btnCatOvertime, btnCatAttendance, btnEdit, btnDelete;

        ViewHolder(@NonNull View v) {
            super(v);
            tvName = v.findViewById(R.id.tvItemEmpName);
            tvNumber = v.findViewById(R.id.tvItemEmpNumber);
            tvMeta = v.findViewById(R.id.tvItemEmpMeta);
            tvTotals = v.findViewById(R.id.tvItemEmpTotals);
            btnCatProjects = v.findViewById(R.id.btnEmpCatProjects);
            btnCatOvertime = v.findViewById(R.id.btnEmpCatOvertime);
            btnCatAttendance = v.findViewById(R.id.btnEmpCatAttendance);
            btnEdit = v.findViewById(R.id.btnEditEmployee);
            btnDelete = v.findViewById(R.id.btnDeleteEmployee);
        }
    }
}
