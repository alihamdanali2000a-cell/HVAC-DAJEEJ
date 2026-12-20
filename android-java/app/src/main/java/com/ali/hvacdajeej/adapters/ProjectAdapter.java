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
import com.ali.hvacdajeej.models.CompletedProject;
import com.ali.hvacdajeej.models.Department;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class ProjectAdapter extends RecyclerView.Adapter<ProjectAdapter.ViewHolder> {

    public interface Listener {
        void onViewDetails(CompletedProject project);
        void onOpenMaps(CompletedProject project);
        void onEdit(CompletedProject project);
        void onDelete(CompletedProject project);
        default void onMarkReady(CompletedProject project) {}
    }

    private final List<CompletedProject> items = new ArrayList<>();
    private final boolean isArabic;
    private final boolean canManageRecords;
    private final boolean canMarkReady;
    private final Listener listener;

    public ProjectAdapter(boolean isArabic, boolean canManageRecords, Listener listener) {
        this(isArabic, canManageRecords, true, listener);
    }

    public ProjectAdapter(boolean isArabic, boolean canManageRecords, boolean canMarkReady, Listener listener) {
        this.isArabic = isArabic;
        this.canManageRecords = canManageRecords;
        this.canMarkReady = canMarkReady;
        this.listener = listener;
    }

    public void submitList(List<CompletedProject> list) {
        items.clear();
        if (list != null) items.addAll(list);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_project, parent, false);
        return new ViewHolder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder h, int position) {
        CompletedProject p = items.get(position);
        Department dept = Department.fromId(p.department);

        h.tvContractName.setText(p.contractName);
        h.tvContractNum.setText("#" + p.contractNumber);

        boolean inProgress = p.isInProgress();
        if (inProgress) {
            h.tvStatusBadge.setText(R.string.project_status_in_progress);
            h.tvStatusBadge.setBackgroundResource(R.drawable.bg_badge_amber);
            h.tvStatusBadge.setTextColor(ContextCompat.getColor(h.itemView.getContext(), R.color.warning_amber));
        } else {
            h.tvStatusBadge.setText(R.string.project_status_completed);
            h.tvStatusBadge.setBackgroundResource(R.drawable.bg_badge_green);
            h.tvStatusBadge.setTextColor(ContextCompat.getColor(h.itemView.getContext(), R.color.success_green));
        }

        String dayAndDate = formatDayAndDate(p.completionDate, isArabic);
        String area = (p.locationArea != null && !p.locationArea.isEmpty()) ? p.locationArea : "-";
        String gpsTag = (p.latitude != null && p.longitude != null)
                ? String.format(Locale.US, " [%s: %.4f, %.4f]",
                "gps".equals(p.locationSource) ? "GPS" : (isArabic ? "موقع" : "Loc"),
                p.latitude, p.longitude)
                : "";
        String durationPart = (p.durationLabel != null && !p.durationLabel.isEmpty())
                ? (isArabic ? "الوقت المنجز: " : "Time spent: ") + p.durationLabel
                : "";
        String notes = (p.notes != null && !p.notes.isEmpty()) ? "\n" + p.notes : "";

        h.tvDetails.setText(
                (isArabic ? "الفنيون: " : "Technicians: ") + p.formatTechniciansList() + "\n"
                        + dept.getLabel(isArabic) + " • " + dayAndDate
                        + (!durationPart.isEmpty() ? " • " + durationPart : "") + "\n"
                        + (isArabic ? "الموقع: " : "Location: ") + area + gpsTag
                        + notes
        );

        h.itemView.setOnClickListener(v -> {
            if (listener != null) listener.onViewDetails(p);
        });
        h.btnDetails.setOnClickListener(v -> {
            if (listener != null) listener.onViewDetails(p);
        });

        boolean hasCoords = p.latitude != null && p.longitude != null;
        h.btnMaps.setVisibility(hasCoords ? View.VISIBLE : View.GONE);
        h.btnMaps.setOnClickListener(v -> {
            if (listener != null && hasCoords) listener.onOpenMaps(p);
        });

        boolean showMarkReady = inProgress && canMarkReady;
        h.btnMarkReady.setVisibility(showMarkReady ? View.VISIBLE : View.GONE);
        h.btnMarkReady.setOnClickListener(v -> {
            if (listener != null) listener.onMarkReady(p);
        });

        h.btnEdit.setVisibility(canManageRecords ? View.VISIBLE : View.GONE);
        h.btnEdit.setOnClickListener(v -> {
            if (listener != null) listener.onEdit(p);
        });

        h.btnDelete.setVisibility(canManageRecords ? View.VISIBLE : View.GONE);
        h.btnDelete.setOnClickListener(v -> {
            if (listener != null) listener.onDelete(p);
        });
    }

    public static String formatDayAndDate(String dateStr, boolean isArabic) {
        if (dateStr == null || dateStr.isEmpty()) return "-";
        try {
            SimpleDateFormat parser = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date parsed = parser.parse(dateStr);
            if (parsed != null) {
                SimpleDateFormat dayFmt = new SimpleDateFormat("EEEE", new Locale(isArabic ? "ar" : "en"));
                return dayFmt.format(parsed) + " · " + dateStr;
            }
        } catch (ParseException ignored) {
        }
        return dateStr;
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final TextView tvContractName, tvStatusBadge, tvContractNum, tvDetails;
        final Button btnMarkReady, btnDetails, btnMaps, btnEdit, btnDelete;

        ViewHolder(@NonNull View v) {
            super(v);
            tvContractName = v.findViewById(R.id.tvProjectContractName);
            tvStatusBadge = v.findViewById(R.id.tvProjectStatusBadge);
            tvContractNum = v.findViewById(R.id.tvProjectContractNum);
            tvDetails = v.findViewById(R.id.tvProjectDetails);
            btnMarkReady = v.findViewById(R.id.btnMarkProjectReady);
            btnDetails = v.findViewById(R.id.btnProjectDetails);
            btnMaps = v.findViewById(R.id.btnProjectMaps);
            btnEdit = v.findViewById(R.id.btnEditProject);
            btnDelete = v.findViewById(R.id.btnDeleteProject);
        }
    }
}
