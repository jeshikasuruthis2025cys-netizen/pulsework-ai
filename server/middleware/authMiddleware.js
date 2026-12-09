import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import Session from "../models/Session.js";

// =====================================
// AUTHENTICATION MIDDLEWARE
// =====================================

const authMiddleware = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Access token required"
            });
        }

        const token = authHeader.slice("Bearer ".length).trim();
        const decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"]
        });

        if (
            decoded.type !== "access" ||
            !mongoose.isValidObjectId(decoded.id) ||
            !mongoose.isValidObjectId(decoded.sid)
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid access token"
            });
        }

        const user = await User.findById(decoded.id)
            .select("+tokenVersion");

        if (!user || !user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Account unavailable"
            });
        }

        if (!user.role) {
            user.role = "member";
            await user.save();
        }

        if (decoded.tokenVersion !== (user.tokenVersion ?? 0)) {
            return res.status(401).json({
                success: false,
                message: "Session expired. Login again."
            });
        }

        const session = await Session.exists({
            _id: decoded.sid,
            user: user._id,
            revokedAt: null,
            expiresAt: { $gt: new Date() }
        });

        if (!session) {
            return res.status(401).json({
                success: false,
                message: "Session expired or revoked. Login again."
            });
        }

        req.user = {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            role: user.role,
            sessionId: decoded.sid
        };

        next();

    } catch (error) {
        if (
            error.name !== "JsonWebTokenError" &&
            error.name !== "TokenExpiredError" &&
            error.name !== "NotBeforeError"
        ) {
            return next(error);
        }

        return res.status(401).json({
            success: false,
            message: "Invalid or expired access token"
        });
    }
};


// =====================================
// MANAGER ONLY
// =====================================

export const managerOnly = (req, res, next) => {

    if (req.user?.role !== "manager") {
        return res.status(403).json({
            success: false,
            message: "Access denied. Manager permission required."
        });
    }

    next();
};


// =====================================
// MEMBER ONLY
// =====================================

export const memberOnly = (req, res, next) => {

    if (req.user?.role !== "member") {
        return res.status(403).json({
            success: false,
            message: "Access denied. Member permission required."
        });
    }

    next();
};


// =====================================
// MANAGER OR MEMBER
// =====================================

export const allowRoles = (...roles) => {

    return (req, res, next) => {

        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to access this resource."
            });
        }

        next();
    };
};

export default authMiddleware;