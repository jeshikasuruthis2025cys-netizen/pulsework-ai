import express from "express";

import {
    createTask,
    getTasks,
    getTaskById,
    updateTask,
    deleteTask
} from "../controllers/TaskController.js";

import authMiddleware, {
    allowRoles
} from "../middleware/authMiddleware.js";

const router = express.Router();

// All task routes require authentication.
router.use(authMiddleware);

// All three roles can access task routes.
// Actual task permissions are checked in TaskController.
router.use(
    allowRoles("admin", "manager", "member")
);

router.post("/", createTask);

router.get("/", getTasks);

router.get("/:id", getTaskById);

router.put("/:id", updateTask);

router.delete("/:id", deleteTask);

export default router;