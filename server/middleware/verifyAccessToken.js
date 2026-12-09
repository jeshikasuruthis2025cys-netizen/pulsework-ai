import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import Session from "../models/Session.js";

// Same checks as authMiddleware, but reusable for Socket.IO.
// Throws an Error with .code = "AUTH_FAILED" | "TOKEN_EXPIRED".

const fail = (message, code = "AUTH_FAILED") => {
    const error = new Error(message);
    error.code = code;
    return error;
};

export const verifyAccessToken = async (token) => {
    if (!token || typeof token !== "string") {
        throw fail("Access token required");
    }

    let decoded;

    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"]
        });
    } catch (error) {
        if (error.name === "TokenExpiredError") {
            throw fail("Access token expired", "TOKEN_EXPIRED");
        }
        throw fail("Invalid access token");
    }

    if (
        decoded.type !== "access" ||
        !mongoose.isValidObjectId(decoded.id) ||
        !mongoose.isValidObjectId(decoded.sid)
    ) {
        throw fail("Invalid access token");
    }

    const user = await User.findById(decoded.id).select("+tokenVersion");

    if (!user || !user.isActive) {
        throw fail("Account unavailable");
    }

    if (decoded.tokenVersion !== (user.tokenVersion ?? 0)) {
        throw fail("Session expired");
    }

    const session = await Session.exists({
        _id: decoded.sid,
        user: user._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() }
    });

    if (!session) {
        throw fail("Session expired or revoked");
    }

    // The role always comes from the database, never from the client.
    return {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        sessionId: decoded.sid
    };
};