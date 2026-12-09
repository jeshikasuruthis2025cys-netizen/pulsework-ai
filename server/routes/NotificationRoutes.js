import express from "express";

import authMiddleware, {
    allowRoles
} from "../middleware/authMiddleware.js";

import {
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead
} from "../controllers/NotificationController.js";

const router = express.Router();

router.use(authMiddleware);
router.use(allowRoles("admin", "manager", "member"));

router.get("/", getNotifications);

// Keep "read-all" ABOVE "/:id/read"
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:id/read", markNotificationRead);

export default router;