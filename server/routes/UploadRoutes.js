import express from "express";
import authMiddleware, {
    allowRoles
} from "../middleware/authMiddleware.js";
import upload from "../middleware/uploadMiddleware.js";
import { uploadFiles } from "../controllers/UploadController.js";

const router = express.Router();

// Authentication required for every upload.
router.use(authMiddleware);
router.use(allowRoles("admin", "manager", "member"));

// Supports single and multiple file uploads.
router.post(
    "/",
    upload.fields([
        { name: "file", maxCount: 20 },
        { name: "files", maxCount: 20 },
        { name: "files[]", maxCount: 20 }
    ]),
    uploadFiles
);

export default router;