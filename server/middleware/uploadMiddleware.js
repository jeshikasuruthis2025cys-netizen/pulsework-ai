import multer from "multer";
import path from "path";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MiB
const allowedExtensions = new Set([
    ".jpg", ".jpeg", ".png", ".gif", ".webp",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx",
    ".ppt", ".pptx", ".txt", ".csv", ".zip",
    ".rar", ".json", ".xml"
]);

const upload = multer({
    storage: multer.memoryStorage(),
    fileFilter: (req, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();

        if (!allowedExtensions.has(extension)) {
            const error = new Error("This file type is not allowed.");
            error.code = "INVALID_FILE_TYPE";
            return callback(error);
        }

        callback(null, true);
    },
    limits: {
        fileSize: MAX_FILE_SIZE,
        files: 20
    }
});

export default upload;