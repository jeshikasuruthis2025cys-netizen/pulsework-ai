import { v2 as cloudinary } from "cloudinary";
import { randomUUID } from "crypto";
import path from "path";

// =====================================
// CLOUDINARY CONFIGURATION
// =====================================

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// =====================================
// UPLOAD FILE TO CLOUDINARY
// =====================================

const uploadToCloudinary = (file) => {
    return new Promise((resolve, reject) => {
        const extension = path.extname(file.originalname);

        const resourceType = file.mimetype.startsWith("image/")
            ? "image"
            : "raw";

        const uploadStream = cloudinary.uploader.upload_stream(
            {
                folder: "pulseworks/tasks",
                public_id: `${randomUUID()}${extension}`,
                resource_type: resourceType,
                use_filename: false,
                unique_filename: false
            },
            (error, result) => {
                if (error) {
                    return reject(error);
                }

                resolve(result);
            }
        );

        uploadStream.end(file.buffer);
    });
};

// =====================================
// UPLOAD FILES
// =====================================

export const uploadFiles = async (req, res) => {
    try {
        const uploadedFiles = [
            ...(req.files?.file || []),
            ...(req.files?.files || []),
            ...(req.files?.["files[]"] || [])
        ];

        if (uploadedFiles.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please select at least one file."
            });
        }

        let folderPaths = [];
        if (req.body.folderPaths) {
            try {
                folderPaths = JSON.parse(req.body.folderPaths);
            } catch {
                return res.status(400).json({
                    success: false,
                    message: "Invalid folder information."
                });
            }

            if (
                !Array.isArray(folderPaths) ||
                folderPaths.length !== uploadedFiles.length ||
                folderPaths.some((folderPath) => typeof folderPath !== "string")
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid folder information."
                });
            }
        }

        if (
            !process.env.CLOUDINARY_CLOUD_NAME ||
            !process.env.CLOUDINARY_API_KEY ||
            !process.env.CLOUDINARY_API_SECRET
        ) {
            return res.status(500).json({
                success: false,
                message: "Cloudinary configuration is missing."
            });
        }

        const results = await Promise.all(
            uploadedFiles.map(async (file, index) => {
                const result = await uploadToCloudinary(file);
                const folderPath = (folderPaths[index] || "")
                    .replace(/\\/g, "/")
                    .split("/")
                    .filter((segment) => segment && segment !== "." && segment !== "..")
                    .join("/");

                return {
                    originalName: file.originalname,
                    fileName: file.originalname,
                    folderPath,
                    fileUrl: result.secure_url,
                    publicId: result.public_id,
                    mimeType: file.mimetype,
                    format: result.format || "",
                    fileType: file.mimetype.startsWith("image/")
                        ? "image"
                        : "file"
                };
            })
        );

        return res.status(200).json({
            success: true,
            message: "Files uploaded successfully.",
            files: results
        });

    } catch (error) {
        console.error("File upload error:", error);

        return res.status(500).json({
            success: false,
            message: "File upload failed.",
            error:
                process.env.NODE_ENV === "development"
                    ? error.message
                    : undefined
        });
    }
};