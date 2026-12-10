import express from "express";
import http from "http";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import morgan from "morgan";

// =====================================
// ROUTE IMPORTS
// =====================================

import AuthRoutes from "./routes/AuthRoutes.js";
import TaskRoutes from "./routes/TaskRoutes.js";
import MemberRoutes from "./routes/MemberRoutes.js";
import AdminRoutes from "./routes/AdminRoutes.js";
import UploadRoutes from "./routes/UploadRoutes.js";
import AIChatRoutes from "./routes/AIChatRoutes.js";
import NotificationRoutes from "./routes/NotificationRoutes.js";
import ActivityRoutes from "./routes/ActivityRoutes.js";

// Socket.IO
import { initSocket } from "./socket/index.js";

// =====================================
// ENVIRONMENT CONFIGURATION
// =====================================

dotenv.config();

const app = express();

const PORT = process.env.PORT || 5000;

// =====================================
// SECURITY MIDDLEWARE
// =====================================

app.use(
    helmet({
        crossOriginResourcePolicy: {
            policy: "cross-origin"
        }
    })
);

// =====================================
// CORS CONFIGURATION
// =====================================

const allowedOrigins = [
    "http://localhost:5173",
    "http://localhost:3000",
    process.env.CLIENT_URL
].filter(Boolean);

app.use(
    cors({
        origin: (origin, callback) => {

            // Allow requests without an Origin header,
            // such as health checks and server-side requests.

            if (!origin || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }

            return callback(
                new Error("Not allowed by CORS")
            );
        },

        credentials: true,

        methods: [
            "GET",
            "POST",
            "PUT",
            "PATCH",
            "DELETE",
            "OPTIONS"
        ],

        allowedHeaders: [
            "Content-Type",
            "Authorization"
        ]
    })
);

// =====================================
// GENERAL MIDDLEWARE
// =====================================

app.use(
    express.json({
        limit: "10mb"
    })
);

app.use(
    express.urlencoded({
        extended: true,
        limit: "10mb"
    })
);

app.use(cookieParser());

// Keep the test output clean
if (process.env.NODE_ENV !== "test") {
    app.use(morgan("dev"));
}

// =====================================
// HEALTH CHECK
// =====================================

app.get("/", (req, res) => {

    res.status(200).json({
        success: true,
        message: "PulseWorks AI API is running.",
        status: "Online",
        timestamp: new Date()
    });

});

app.get("/api/health", (req, res) => {

    res.status(200).json({
        success: true,
        message: "PulseWorks AI backend is healthy.",
        database:
            mongoose.connection.readyState === 1
                ? "Connected"
                : "Disconnected"
    });

});

// =====================================
// API ROUTES
// =====================================

// Authentication
app.use("/api/auth", AuthRoutes);

// Task management
app.use("/api/tasks", TaskRoutes);

// Member management
app.use("/api/members", MemberRoutes);

// Admin management
app.use("/api/admin", AdminRoutes);

// File uploads
app.use("/api/upload", UploadRoutes);

// AI Chat
app.use("/api/ai-chat", AIChatRoutes);

// Notifications (own notifications only)
app.use("/api/notifications", NotificationRoutes);

// Team activity feed (manager only)
app.use("/api/activity", ActivityRoutes);

// =====================================
// 404 HANDLER
// =====================================

app.use((req, res) => {

    return res.status(404).json({
        success: false,
        message: `Route not found: ${req.method} ${req.originalUrl}`
    });

});

// =====================================
// GLOBAL ERROR HANDLER
// =====================================

app.use((error, req, res, next) => {

    console.error("SERVER ERROR:", error);

    if (res.headersSent) {
        return next(error);
    }

    // CORS error
    if (error.message === "Not allowed by CORS") {
        return res.status(403).json({
            success: false,
            message: "Cross-origin request not allowed."
        });
    }

    // Mongoose validation error
    if (error.name === "ValidationError") {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    // Invalid MongoDB ObjectId
    if (error.name === "CastError") {
        return res.status(400).json({
            success: false,
            message: "Invalid resource ID."
        });
    }

    // Duplicate MongoDB entry
    if (error.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "This record already exists."
        });
    }

    // Multer file size error
    if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
            success: false,
            message: "Each uploaded file must be 10 MB or smaller."
        });
    }

    if (error.code === "LIMIT_FILE_COUNT") {
        return res.status(400).json({
            success: false,
            message: "You can upload up to 20 files at a time."
        });
    }

    if (error.code === "INVALID_FILE_TYPE") {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    return res.status(error.status || 500).json({
        success: false,
        message:
            process.env.NODE_ENV === "production"
                ? "Internal server error."
                : error.message || "Something went wrong."
    });

});

// =====================================
// DATABASE CONNECTION
// =====================================

const startServer = async () => {

    try {

        if (!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is missing in .env");
        }

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is missing in .env");
        }

        if (!process.env.REFRESH_TOKEN_SECRET) {
            throw new Error(
                "REFRESH_TOKEN_SECRET is missing in .env"
            );
        }

        await mongoose.connect(process.env.MONGO_URI);

        console.log("-----------------------------------");
        console.log("MongoDB Connected Successfully");
        console.log("-----------------------------------");

        // Express and Socket.IO share ONE http server / port
        const httpServer = http.createServer(app);

        initSocket(httpServer, allowedOrigins);

        httpServer.listen(PORT, () => {

            console.log("");
            console.log("===================================");
            console.log("       PULSEWORKS AI SERVER");
            console.log("===================================");
            console.log(`Server running on port ${PORT}`);
            console.log(`Local: http://localhost:${PORT}`);
            console.log(`Health: http://localhost:${PORT}/api/health`);
            console.log("-----------------------------------");
            console.log("API ROUTES");
            console.log("-----------------------------------");
            console.log("/api/auth");
            console.log("/api/tasks");
            console.log("/api/members");
            console.log("/api/admin");
            console.log("/api/upload");
            console.log("/api/ai-chat");
            console.log("/api/notifications");
            console.log("/api/activity");
            console.log("Socket.IO  : enabled");
            console.log("===================================");

        });

    } catch (error) {

        console.error("SERVER STARTUP ERROR:", error.message);

        process.exit(1);

    }

};

// =====================================
// START SERVER
// =====================================

// Tests (supertest) import the app and manage their own database,
// so the server must not auto-start when NODE_ENV=test.
if (process.env.NODE_ENV !== "test") {
    startServer();
}

export default app;