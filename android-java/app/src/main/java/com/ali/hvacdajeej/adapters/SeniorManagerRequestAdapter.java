package com.ali.hvacdajeej.adapters;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.ali.hvacdajeej.R;
import com.ali.hvacdajeej.models.UserProfile;

import java.util.ArrayList;
import java.util.List;

public class SeniorManagerRequestAdapter extends RecyclerView.Adapter<SeniorManagerRequestAdapter.ViewHolder> {

    public interface ActionListener {
        void onApprove(UserProfile user);
        void onReject(UserProfile user);
    }

    private final List<UserProfile> items = new ArrayList<>();
    private final ActionListener listener;

    public SeniorManagerRequestAdapter(ActionListener listener) {
        this.listener = listener;
    }

    public void submitList(List<UserProfile> list) {
        items.clear();
        if (list != null) items.addAll(list);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_manager_request, parent, false);
        return new ViewHolder(v);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder h, int position) {
        UserProfile u = items.get(position);
        h.tvName.setText(u.fullName);
        String contact = (u.email != null && !u.email.isEmpty()) ? u.email : u.phone;
        h.tvContact.setText(contact + " • " + (u.approvalStatus != null ? u.approvalStatus : "pending"));

        h.btnApprove.setOnClickListener(v -> {
            if (listener != null) listener.onApprove(u);
        });
        h.btnReject.setOnClickListener(v -> {
            if (listener != null) listener.onReject(u);
        });
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final TextView tvName, tvContact;
        final Button btnApprove, btnReject;

        ViewHolder(@NonNull View v) {
            super(v);
            tvName = v.findViewById(R.id.tvManagerName);
            tvContact = v.findViewById(R.id.tvManagerContact);
            btnApprove = v.findViewById(R.id.btnApproveManager);
            btnReject = v.findViewById(R.id.btnRejectManager);
        }
    }
}
