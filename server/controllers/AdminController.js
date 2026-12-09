import User from "../models/User.js";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { disconnectUser } from "../socket/index.js";

// =====================================
// HELPER: CHECK VALID OBJECT ID
// =====================================

const isValidId = (id) => {
    return mongoose.Types.ObjectId.isValid(id);
};

// =====================================
// HELPER: CHECK ADMIN ACCESS
// =====================================

const isAdmin = (req) => {
    return req.user?.role === "admin";
};

// =====================================
// 1. GET ADMIN AND MANAGER ACCOUNTS
// GET /api/admin/users
// =====================================

export const getAdminUsers = async (req, res) => {
    try {
        if (!isAdmin(req)) {
            return res.status(403).json({
                success: false,
                message: "Only admins can manage privileged accounts."
            });
        }

        const users = await User.find({
            role: { $in: ["admin", "manager"] }
        })
            .select("-password -tokenVersion")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: users.length,
            users
        });

    } catch (error) {
        console.error("Get admin users error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin and manager accounts."
        });
    }
};

// =====================================
// 2. CREATE ADMIN OR MANAGER
// POST /api/admin/users
// =====================================

export const createPrivilegedUser = async (req, res) => {
    try {
        if (!isAdmin(req)) {
            return res.status(403).json({
                success: false,
                message: "Only admins can create admin or manager accounts."
            });
        }

        const { name, email, password, role } = req.body;

        if (!name || !email || !password || !role) {
            return res.status(400).json({
                success: false,
                message: "Name, email, password and role are required."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        if (!["admin", "manager"].includes(role)) {
            return res.status(400).json({
                success: false,
                message: "Only admin or manager roles can be created here."
            });
        }

        if (name.trim().length < 2 || name.trim().length > 100) {
            return res.status(400).json({
                success: false,
                message: "Name must contain between 2 and 100 characters."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must contain at least 8 characters."
            });
        }

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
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
            message: `${role} account created successfully.`,
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                isActive: user.isActive,
                createdAt: user.createdAt
            }
        });

    } catch (error) {
        console.error("Create privileged user error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "This email is already registered."
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to create account."
        });
    }
};

// =====================================
// 3. UPDATE ADMIN OR MANAGER
// PUT /api/admin/users/:id
// =====================================

export const updatePrivilegedUser = async (req, res) => {
    try {
        if (!isAdmin(req)) {
            return res.status(403).json({
                success: false,
                message: "Only admins can update privileged accounts."
            });
        }

        const { id } = req.params;
        const { name, role, isActive } = req.body;

        if (!isValidId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID."
            });
        }

        const user = await User.findById(id).select("+tokenVersion");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        const wasActiveAdmin = user.role === "admin" && user.isActive;
        const previousRole = user.role;
        const previousActiveState = user.isActive;

        if (!["admin", "manager"].includes(user.role)) {
            return res.status(403).json({
                success: false,
                message: "This endpoint only manages admin and manager accounts."
            });
        }

        // Prevent an admin from disabling or demoting their own account.
        const isSelf = String(user._id) === String(req.user.id);

        if (isSelf) {
            if (role && role !== "admin") {
                return res.status(400).json({
                    success: false,
                    message: "You cannot change your own admin role."
                });
            }

            if (isActive === false) {
                return res.status(400).json({
                    success: false,
                    message: "You cannot deactivate your own account."
                });
            }
        }

        if (name !== undefined) {
            if (
                typeof name !== "string" ||
                name.trim().length < 2 ||
                name.trim().length > 100
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Name must contain between 2 and 100 characters."
                });
            }

            user.name = name.trim();
        }

        if (role !== undefined) {
            if (!["admin", "manager"].includes(role)) {
                return res.status(400).json({
                    success: false,
                    message: "Role must be admin or manager."
                });
            }

            user.role = role;
        }

        if (isActive !== undefined) {
            if (typeof isActive !== "boolean") {
                return res.status(400).json({
                    success: false,
                    message: "isActive must be true or false."
                });
            }

            user.isActive = isActive;
        }

        if (wasActiveAdmin && (user.role !== "admin" || !user.isActive)) {
            const remainingActiveAdmins = await User.countDocuments({
                _id: { $ne: user._id },
                role: "admin",
                isActive: true
            });

            if (remainingActiveAdmins === 0) {
                return res.status(400).json({
                    success: false,
                    message: "You cannot demote or deactivate the last active admin."
                });
            }
        }

        // Invalidate existing access tokens when account status changes.
        if (isActive === false && user.isActive === false) {
            user.tokenVersion = (user.tokenVersion || 0) + 1;
        }

        await user.save();
        if (
            previousRole !== user.role ||
            previousActiveState !== user.isActive
        ) {
            disconnectUser(user._id.toString());
        }

        return res.status(200).json({
            success: true,
            message: "Account updated successfully.",
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                isActive: user.isActive,
                updatedAt: user.updatedAt
            }
        });

    } catch (error) {
        console.error("Update privileged user error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update account."
        });
    }
};

// =====================================
// 4. DEACTIVATE ADMIN OR MANAGER
// DELETE /api/admin/users/:id
// =====================================

export const deactivatePrivilegedUser = async (req, res) => {
    try {
        if (!isAdmin(req)) {
            return res.status(403).json({
                success: false,
                message: "Only admins can deactivate privileged accounts."
            });
        }

        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID."
            });
        }

        if (String(id) === String(req.user.id)) {
            return res.status(400).json({
                success: false,
                message: "You cannot deactivate your own account."
            });
        }

        const user = await User.findById(id).select("+tokenVersion");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        if (!["admin", "manager"].includes(user.role)) {
            return res.status(403).json({
                success: false,
                message: "This endpoint only manages admin and manager accounts."
            });
        }

        if (!user.isActive) {
            return res.status(400).json({
                success: false,
                message: "This account is already inactive."
            });
        }

        if (user.role === "admin") {
            const activeAdminCount = await User.countDocuments({
                role: "admin",
                isActive: true
            });

            if (activeAdminCount <= 1) {
                return res.status(400).json({
                    success: false,
                    message: "You cannot deactivate the last active admin."
                });
            }
        }

        user.isActive = false;
        user.tokenVersion = (user.tokenVersion || 0) + 1;

        await user.save();
        disconnectUser(user._id.toString());

        return res.status(200).json({
            success: true,
            message: `${user.role} account deactivated successfully.`
        });

    } catch (error) {
        console.error("Deactivate privileged user error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to deactivate account."
        });
    }
};