import express from "express";

import authMiddleware, {
    allowRoles
} from "../middleware/authMiddleware.js";
import aiRateLimiter from "../middleware/aiRateLimiter.js";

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

router.post("/", aiRateLimiter, chatWithAI);

router.get("/history", getChatHistory);

router.delete("/history", clearChatHistory);

export default router;