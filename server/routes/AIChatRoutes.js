import express from "express";
import rateLimit from "express-rate-limit";

import authMiddleware, {
    allowRoles
} from "../middleware/authMiddleware.js";

import {
    chatWithAI,
    clearChatHistory,
    getChatHistory
} from "../controllers/AIChatController.js";

const router = express.Router();

router.use(authMiddleware);

router.use(
    allowRoles("admin", "manager", "member")
);

const aiChatLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user.id,
    message: {
        success: false,
        message: "AI chat limit reached. Try again in a minute."
    }
});

router.post("/", aiChatLimiter, chatWithAI);

router.get("/history", getChatHistory);

router.delete("/history", clearChatHistory);

export default router;