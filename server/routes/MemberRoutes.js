import express from "express";

import authMiddleware, {
    allowRoles
} from "../middleware/authMiddleware.js";

import {
    getAllMembers,
    getMemberById,
    addMember,
    updateMember,
    removeMember
} from "../controllers/MemberController.js";

const router = express.Router();

router.use(authMiddleware);

// Admin and Manager
router.get(
    "/",
    allowRoles("admin", "manager"),
    getAllMembers
);

router.post(
    "/",
    allowRoles("admin", "manager"),
    addMember
);

router.delete(
    "/:id",
    allowRoles("admin", "manager"),
    removeMember
);

// Authenticated user profile access
router.get("/:id", getMemberById);
router.put("/:id", updateMember);

export default router;