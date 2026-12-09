import "dotenv/config";

import express from "express";
import http from "http";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";
import morgan from "morgan";

// =====================================
// DATABASE
// =====================================

import connectDB from "./config/db.js";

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

// =====================================
// SOCKET.IO
// =====================================

import { initSocket } from "./socket/index.js";

// =====================================
// INITIALIZE EXPRESS
// =====================================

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
    "http://localhost:5174",
    "http://localhost:3000",

    // Production frontend
    "https://pulseworks-ai-frontend.vercel.app",

    // Environment variables
    process.env.CLIENT_URL,
    process.env.FRONTEND_URL
]
    .filter(Boolean)
    .map((origin) =>
        origin.trim().replace(/\/+$/, "")
    );

app.use(
    cors({
        origin: (origin, callback) => {

            // Allow requests without Origin
            if (!origin) {
                return callback(null, true);
            }

            const normalizedOrigin = origin
                .trim()
                .replace(/\/+$/, "");

            if (allowedOrigins.includes(normalizedOrigin)) {
                return callback(null, true);
            }

            console.error("Blocked CORS origin:", origin);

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
// BODY PARSING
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

app.use(morgan("dev"));

// =====================================
// API RATE LIMITER
// =====================================

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many requests. Please try again later."
    }
});

app.use("/api", apiLimiter);

// =====================================
// ROOT ROUTE
// =====================================

app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Welcome to PulseWorks AI Backend",
        version: "1.0.0"
    });
});

// =====================================
// HEALTH CHECK
// =====================================

app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "PulseWorks AI server is running",
        database: "Check MongoDB connection",
        timestamp: new Date().toISOString()
    });
});

// =====================================
// AUTHENTICATION
// =====================================

app.use("/api/auth", AuthRoutes);

// =====================================
// TASK MANAGEMENT
// =====================================

app.use("/api/tasks", TaskRoutes);

// =====================================
// MEMBER MANAGEMENT
// =====================================

app.use("/api/members", MemberRoutes);

// =====================================
// ADMIN MANAGEMENT
// =====================================

app.use("/api/admin", AdminRoutes);

// =====================================
// FILE UPLOADS
// =====================================

app.use("/api/upload", UploadRoutes);

// =====================================
// AI CHATBOT
// =====================================

app.use("/api/ai", AIChatRoutes);

// =====================================
// NOTIFICATIONS
// =====================================

app.use("/api/notifications", NotificationRoutes);

// =====================================
// ACTIVITY FEED
// =====================================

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

    if (error.message === "Not allowed by CORS") {
        return res.status(403).json({
            success: false,
            message: "Cross-origin request not allowed."
        });
    }

    if (error.name === "ValidationError") {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    if (error.name === "CastError") {
        return res.status(400).json({
            success: false,
            message: "Invalid resource ID."
        });
    }

    if (error.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "This record already exists."
        });
    }

    if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
            success: false,
            message: "Uploaded file exceeds the size limit."
        });
    }

    if (error.code === "LIMIT_FILE_COUNT") {
        return res.status(400).json({
            success: false,
            message: "You can upload up to 20 files."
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
// DATABASE + SERVER START
// =====================================

const startServer = async () => {

    try {

        // Check required environment variables
        if (!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is missing.");
        }

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is missing.");
        }

        if (!process.env.REFRESH_TOKEN_SECRET) {
            throw new Error("REFRESH_TOKEN_SECRET is missing.");
        }

        // Connect MongoDB
        await connectDB();

        console.log("MongoDB Connected Successfully");

        // Create HTTP server
        const httpServer = http.createServer(app);

        // Initialize Socket.IO
        initSocket(httpServer, allowedOrigins);

        // Start server
        httpServer.listen(PORT, () => {

            console.log("-----------------------------------");
            console.log("       PULSEWORKS AI SERVER");
            console.log("-----------------------------------");

            console.log(`Server running on port ${PORT}`);
            console.log(`Health: /api/health`);

            console.log("-----------------------------------");
            console.log("API ROUTES");
            console.log("-----------------------------------");

            console.log("/api/auth");
            console.log("/api/tasks");
            console.log("/api/members");
            console.log("/api/admin");
            console.log("/api/upload");
            console.log("/api/ai");
            console.log("/api/notifications");
            console.log("/api/activity");

            console.log("-----------------------------------");
            console.log("Socket.IO enabled");
            console.log("-----------------------------------");

        });

    } catch (error) {

        console.error(
            "SERVER STARTUP ERROR:",
            error.message
        );

        process.exit(1);
    }
};

// =====================================
// START APPLICATION
// =====================================

startServer();

export default app;