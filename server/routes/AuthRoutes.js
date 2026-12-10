import express from "express";
import rateLimit from "express-rate-limit";

import validateMiddleware from "../middleware/validateMiddleware.js";
import {
    forgotPasswordSchema,
    registerSchema,
    resetPasswordSchema
} from "../validations/authValidation.js";

import authMiddleware, {
    allowRoles
} from "../middleware/authMiddleware.js";

import {
    register,
    login,
    refreshAccessToken,
    logout,
    logoutAll,
    updatePassword,
    forgotPassword,
    resetPassword,
    getSessions,
    revokeSession
} from "../controllers/AuthController.js";

const router = express.Router();

// =====================================
// PUBLIC AUTH ROUTES
// =====================================

// Limits mass sign-ups from one IP
const registerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many registration attempts. Try again later."
    }
});

router.post(
    "/register",
    registerLimiter,
    validateMiddleware(registerSchema),
    register
);

router.post("/login", login);

router.post("/refresh", refreshAccessToken);

router.post(
    "/forgot-password",
    validateMiddleware(forgotPasswordSchema),
    forgotPassword
);

// The client sends { token, newPassword } in the body to this URL
router.post(
    "/reset-password",
    validateMiddleware(resetPasswordSchema),
    resetPassword
);

// Older URL form, kept so nothing else breaks
router.post("/reset-password/:token", resetPassword);

// Older URL form, kept so nothing else breaks
router.post("/reset-password/:token", resetPassword);

// =====================================
// PROTECTED AUTH ROUTES
// =====================================

router.use(authMiddleware);

router.use(
    allowRoles("admin", "manager", "member")
);

router.post("/logout", logout);

router.post("/logout-all", logoutAll);

router.put("/update-password", updatePassword);

router.get("/sessions", getSessions);

router.delete("/sessions/:sessionId", revokeSession);

export default router;