import express from "express";

import authMiddleware from "../middleware/authMiddleware.js";
import { allowRoles } from "../middleware/authMiddleware.js";

import {
    getAdminUsers,
    createPrivilegedUser,
    updatePrivilegedUser,
    deactivatePrivilegedUser
} from "../controllers/AdminController.js";

const router = express.Router();

// All admin routes require authentication.
router.use(authMiddleware);

// Only Admin can access these routes.
router.use(allowRoles("admin"));

// Get all Admin and Manager accounts.
router.get("/users", getAdminUsers);

// Create Admin or Manager.
router.post("/users", createPrivilegedUser);

// Update Admin or Manager.
router.put("/users/:id", updatePrivilegedUser);

// Deactivate Admin or Manager.
router.delete("/users/:id", deactivatePrivilegedUser);

export default router;