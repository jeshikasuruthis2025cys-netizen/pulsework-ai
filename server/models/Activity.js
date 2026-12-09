import mongoose from "mongoose";

const activitySchema = new mongoose.Schema(
    {
        actor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        action: {
            type: String,
            enum: [
                "task_created",
                "task_updated",
                "task_status_changed",
                "task_priority_changed",
                "task_assigned",
                "task_deleted",
                "member_added",
                "member_deactivated"
            ],
            required: true
        },

        // Stored as plain values so the feed still makes sense
        // after a task is deleted.
        taskId: { type: mongoose.Schema.Types.ObjectId, default: null },
        taskTitle: { type: String, default: "", maxlength: 200 },

        targetUser: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        message: { type: String, required: true, maxlength: 500 }
    },
    { timestamps: true }
);

activitySchema.index({ createdAt: -1 });

// Auto-delete activity after 90 days
activitySchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: 90 * 24 * 60 * 60 }
);

export default mongoose.model("Activity", activitySchema);