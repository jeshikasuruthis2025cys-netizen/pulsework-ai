import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import { emitToUser } from "../socket/index.js";

const syncUnreadCount = async (userId) => {
    const unreadCount = await Notification.countDocuments({
        user: userId,
        isRead: false
    });

    // Updates the badge on every open tab/device of this user
    emitToUser(userId, "notification:sync", { unreadCount });

    return unreadCount;
};

// GET /api/notifications  (only the logged-in user's own)
export const getNotifications = async (req, res) => {
    try {
        const limit = Math.min(
            Math.max(parseInt(req.query.limit, 10) || 30, 1),
            100
        );

        const [notifications, unreadCount] = await Promise.all([
            Notification.find({ user: req.user.id })
                .populate("actor", "name")
                .sort({ createdAt: -1 })
                .limit(limit),
            Notification.countDocuments({
                user: req.user.id,
                isRead: false
            })
        ]);

        return res.status(200).json({
            success: true,
            unreadCount,
            notifications
        });
    } catch (error) {
        console.error("GET NOTIFICATIONS ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to fetch notifications"
        });
    }
};

// PATCH /api/notifications/:id/read
export const markNotificationRead = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid notification ID"
            });
        }

        // "user: req.user.id" = ownership check
        const notification = await Notification.findOneAndUpdate(
            { _id: req.params.id, user: req.user.id },
            { $set: { isRead: true } },
            { new: true }
        );

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        const unreadCount = await syncUnreadCount(req.user.id);

        return res.status(200).json({ success: true, unreadCount });
    } catch (error) {
        console.error("MARK READ ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to update notification"
        });
    }
};

// PATCH /api/notifications/read-all
export const markAllNotificationsRead = async (req, res) => {
    try {
        await Notification.updateMany(
            { user: req.user.id, isRead: false },
            { $set: { isRead: true } }
        );

        const unreadCount = await syncUnreadCount(req.user.id);

        return res.status(200).json({ success: true, unreadCount });
    } catch (error) {
        console.error("MARK ALL READ ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to update notifications"
        });
    }
};