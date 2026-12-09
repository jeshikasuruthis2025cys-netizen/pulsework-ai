import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
    {
        // Who receives this notification
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },

        type: {
            type: String,
            enum: [
                "task_assigned",
                "task_unassigned",
                "task_status_changed",
                "task_priority_changed",
                "task_updated",
                "task_deleted"
            ],
            required: true
        },

        title: { type: String, required: true, maxlength: 200 },
        message: { type: String, default: "", maxlength: 500 },

        task: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Task",
            default: null
        },

        actor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        isRead: { type: Boolean, default: false }
    },
    { timestamps: true }
);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

// Auto-delete notifications after 60 days
notificationSchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: 60 * 24 * 60 * 60 }
);

export default mongoose.model("Notification", notificationSchema);