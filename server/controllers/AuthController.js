import User from "../models/User.js";
import Session from "../models/Session.js";

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";

import {
    disconnectSession,
    disconnectUser
} from "../socket/index.js";

// =====================================
// TOKEN SETTINGS
// =====================================

const ACCESS_TOKEN_EXPIRY = "15m";
const REFRESH_TOKEN_DAYS = 7;

// =====================================
// REFRESH COOKIE OPTIONS
// =====================================

const refreshCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite:
        process.env.NODE_ENV === "production"
            ? "none"
            : "lax",
    path: "/api/auth",
    maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000
};

// =====================================
// HASH TOKEN
// =====================================

const hashToken = (token) => {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
};

// =====================================
// GENERATE ACCESS TOKEN
// =====================================

const generateAccessToken = (user, sessionId) => {
    return jwt.sign(
        {
            id: user._id.toString(),
            role: user.role,
            sid: sessionId,
            tokenVersion: user.tokenVersion ?? 0,
            type: "access"
        },
        process.env.JWT_SECRET,
        {
            expiresIn: ACCESS_TOKEN_EXPIRY,
            algorithm: "HS256"
        }
    );
};

// =====================================
// GENERATE REFRESH TOKEN
// =====================================

const generateRefreshToken = (user, sessionId) => {
    return jwt.sign(
        {
            id: user._id.toString(),
            sid: sessionId,
            type: "refresh"
        },
        process.env.REFRESH_TOKEN_SECRET,
        {
            expiresIn: "7d",
            algorithm: "HS256"
        }
    );
};

// =====================================
// CREATE SESSION
// =====================================

const createSession = async (user, req, res) => {
    const expiresAt = new Date(
        Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000
    );

    const session = await Session.create({
        user: user._id,
        refreshTokenHash: "temporary",
        userAgent: req.headers["user-agent"] || "Unknown",
        ipAddress: req.ip,
        expiresAt
    });

    const refreshToken = generateRefreshToken(
        user,
        session._id.toString()
    );

    session.refreshTokenHash = hashToken(refreshToken);

    await session.save();

    res.cookie(
        "pulseworks_refresh",
        refreshToken,
        refreshCookieOptions
    );

    return generateAccessToken(
        user,
        session._id.toString()
    );
};

// =====================================
// REGISTER
// =====================================

export const registerUser = async (req, res) => {
    try {
        const {
            name,
            email,
            password,
            role = "member"
        } = req.body;

        const normalizedEmail = email.trim().toLowerCase();

        if (!["admin", "manager", "member"].includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Choose a valid account role."
            });
        }

        if (role === "admin") {
            const existingAdmin = await User.exists({
                role: "admin"
            });

            if (existingAdmin) {
                return res.status(403).json({
                    success: false,
                    message: "An Admin already exists. Ask an Admin to create another account."
                });
            }
        }

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email already registered. Please login."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role,
            isActive: true,
            tokenVersion: 0
        });

        return res.status(201).json({
            success: true,
            message: `${role.charAt(0).toUpperCase()}${role.slice(1)} registration successful.`,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("REGISTER ERROR:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Email already registered. Please login."
            });
        }

        return res.status(500).json({
            success: false,
            message: "Registration failed"
        });
    }
};

// =====================================
// LOGIN
// =====================================

export const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const user = await User.findOne({
            email: normalizedEmail
        }).select("+password");

        const passwordMatch = user?.password
            ? await bcrypt.compare(password, user.password)
            : false;

        if (!user || !user.isActive || !passwordMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        if (user.tokenVersion == null) {
            user.tokenVersion = 0;
            await user.save();
        }

        const accessToken = await createSession(
            user,
            req,
            res
        );

        return res.status(200).json({
            success: true,
            message: "Login successful",
            accessToken,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("LOGIN ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Login failed"
        });
    }
};

// =====================================
// REFRESH ACCESS TOKEN
// =====================================

export const refreshAccessToken = async (req, res) => {
    try {
        const refreshToken = req.cookies?.pulseworks_refresh;

        if (!refreshToken) {
            return res.status(401).json({
                success: false,
                message: "Refresh token missing"
            });
        }

        const decoded = jwt.verify(
            refreshToken,
            process.env.REFRESH_TOKEN_SECRET,
            {
                algorithms: ["HS256"]
            }
        );

        if (decoded.type !== "refresh") {
            return res.status(401).json({
                success: false,
                message: "Invalid refresh token"
            });
        }

        const session = await Session.findOne({
            _id: decoded.sid,
            user: decoded.id,
            revokedAt: null,
            expiresAt: {
                $gt: new Date()
            }
        }).select("+refreshTokenHash");

        if (
            !session ||
            session.refreshTokenHash !== hashToken(refreshToken)
        ) {
            return res.status(401).json({
                success: false,
                message: "Session expired or revoked"
            });
        }

        const user = await User.findById(decoded.id);

        if (!user || !user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Account unavailable"
            });
        }

        const newRefreshToken = generateRefreshToken(
            user,
            session._id.toString()
        );

        session.refreshTokenHash = hashToken(newRefreshToken);

        await session.save();

        res.cookie(
            "pulseworks_refresh",
            newRefreshToken,
            refreshCookieOptions
        );

        const accessToken = generateAccessToken(
            user,
            session._id.toString()
        );

        return res.json({
            success: true,
            accessToken
        });

    } catch (error) {
        console.error("REFRESH ERROR:", error);

        return res.status(401).json({
            success: false,
            message: "Refresh token invalid or expired"
        });
    }
};

// =====================================
// LOGOUT
// =====================================

export const logoutUser = async (req, res) => {
    try {
        const refreshToken = req.cookies?.pulseworks_refresh;

        if (refreshToken) {
            try {
                const decoded = jwt.verify(
                    refreshToken,
                    process.env.REFRESH_TOKEN_SECRET,
                    {
                        algorithms: ["HS256"]
                    }
                );

                await Session.updateOne(
                    {
                        _id: decoded.sid,
                        user: req.user.id
                    },
                    {
                        $set: {
                            revokedAt: new Date()
                        }
                    }
                );

            } catch (error) {
                console.error(
                    "LOGOUT TOKEN ERROR:",
                    error.message
                );
            }
        }

        disconnectSession(req.user.sessionId);

        res.clearCookie(
            "pulseworks_refresh",
            refreshCookieOptions
        );

        return res.json({
            success: true,
            message: "Logout successful"
        });

    } catch (error) {
        console.error("LOGOUT ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Logout failed"
        });
    }
};

// =====================================
// LOGOUT ALL DEVICES
// =====================================

export const logoutAllSessions = async (req, res) => {
    try {
        await Session.updateMany(
            {
                user: req.user.id,
                revokedAt: null
            },
            {
                $set: {
                    revokedAt: new Date()
                }
            }
        );

        await User.findByIdAndUpdate(req.user.id, {
            $inc: {
                tokenVersion: 1
            }
        });

        disconnectUser(req.user.id);

        res.clearCookie(
            "pulseworks_refresh",
            refreshCookieOptions
        );

        return res.json({
            success: true,
            message: "All sessions revoked successfully"
        });

    } catch (error) {
        console.error("LOGOUT ALL ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Logout failed"
        });
    }
};

// =====================================
// UPDATE PASSWORD
// =====================================

export const updatePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        const user = await User.findById(req.user.id)
            .select("+password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const passwordMatch = await bcrypt.compare(
            currentPassword,
            user.password
        );

        if (!passwordMatch) {
            return res.status(400).json({
                success: false,
                message: "Current password is incorrect"
            });
        }

        if (currentPassword === newPassword) {
            return res.status(400).json({
                success: false,
                message: "New password must be different"
            });
        }

        user.password = await bcrypt.hash(newPassword, 12);

        user.tokenVersion = (user.tokenVersion ?? 0) + 1;

        await user.save();

        await Session.updateMany(
            {
                user: user._id,
                revokedAt: null
            },
            {
                $set: {
                    revokedAt: new Date()
                }
            }
        );

        disconnectUser(user._id.toString());

        res.clearCookie(
            "pulseworks_refresh",
            refreshCookieOptions
        );

        return res.json({
            success: true,
            message: "Password updated. Please login again."
        });

    } catch (error) {
        console.error("UPDATE PASSWORD ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Password update failed"
        });
    }
};

// =====================================
// FORGOT PASSWORD
// =====================================

export const forgotPassword = async (req, res) => {
    try {
        const { email } = req.body;

        const user = await User.findOne({
            email: email.trim().toLowerCase()
        });

        const genericMessage =
            "If the account exists, password reset instructions will be sent.";

        if (!user) {
            return res.json({
                success: true,
                message: genericMessage
            });
        }

        const resetToken = crypto.randomBytes(32).toString("hex");

        user.resetPasswordToken = hashToken(resetToken);

        user.resetPasswordExpires =
            Date.now() + 15 * 60 * 1000;

        await user.save();

        return res.json({
            success: true,
            message: genericMessage,
            ...(process.env.NODE_ENV !== "production"
                ? {
                    developmentResetToken: resetToken
                }
                : {})
        });

    } catch (error) {
        console.error("FORGOT PASSWORD ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Password reset request failed"
        });
    }
};

// =====================================
// RESET PASSWORD
// =====================================

export const resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body;

        const user = await User.findOne({
            resetPasswordToken: hashToken(token),
            resetPasswordExpires: {
                $gt: new Date()
            }
        }).select("+password");

        if (!user || !user.isActive) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired reset token"
            });
        }

        user.password = await bcrypt.hash(newPassword, 12);

        user.tokenVersion = (user.tokenVersion ?? 0) + 1;

        user.resetPasswordToken = null;
        user.resetPasswordExpires = null;

        await user.save();

        await Session.updateMany(
            {
                user: user._id,
                revokedAt: null
            },
            {
                $set: {
                    revokedAt: new Date()
                }
            }
        );

        disconnectUser(user._id.toString());

        res.clearCookie(
            "pulseworks_refresh",
            refreshCookieOptions
        );

        return res.json({
            success: true,
            message: "Password reset successful. Please login again."
        });

    } catch (error) {
        console.error("RESET PASSWORD ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Password reset failed"
        });
    }
};

// =====================================
// VIEW ACTIVE SESSIONS
// =====================================

export const getSessions = async (req, res) => {
    try {
        const sessions = await Session.find({
            user: req.user.id,
            revokedAt: null,
            expiresAt: {
                $gt: new Date()
            }
        })
            .select("-refreshTokenHash")
            .sort({
                createdAt: -1
            });

        return res.json({
            success: true,
            sessions
        });

    } catch (error) {
        console.error("GET SESSIONS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve sessions"
        });
    }
};

// =====================================
// REVOKE SESSION
// =====================================

export const revokeSession = async (req, res) => {
    try {
        const session = await Session.findOneAndUpdate(
            {
                _id: req.params.sessionId,
                user: req.user.id,
                revokedAt: null
            },
            {
                $set: {
                    revokedAt: new Date()
                }
            },
            {
                new: true
            }
        );

        if (!session) {
            return res.status(404).json({
                success: false,
                message: "Session not found"
            });
        }

        disconnectSession(session._id.toString());

        return res.json({
            success: true,
            message: "Session revoked successfully"
        });

    } catch (error) {
        console.error("REVOKE SESSION ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to revoke session"
        });
    }
};

// =====================================
// EXPORT ALIASES
// =====================================

export {
    registerUser as register,
    loginUser as login,
    logoutUser as logout,
    logoutAllSessions as logoutAll
};