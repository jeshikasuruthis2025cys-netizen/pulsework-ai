import express from "express";
import authMiddleware, { allowRoles } from "../middleware/authMiddleware.js";
import { getActivity } from "../controllers/ActivityController.js";

const router = express.Router();

router.use(authMiddleware);
router.use(allowRoles("admin", "manager"));
router.get("/", getActivity);

export default router;