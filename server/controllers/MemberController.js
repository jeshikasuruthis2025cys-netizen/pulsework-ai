import User from "../models/User.js";
import bcrypt from "bcryptjs";
import { handleMemberChanged } from "../services/realtimeService.js";

// =====================================
// GET ALL MEMBERS
// Admin and Manager
// =====================================

export const getAllMembers = async (req, res) => {
    try {
        if (!["admin", "manager"].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Access denied"
            });
        }

        const members = await User.find({
            role: "member",
            isActive: true
        })
            .select("-password -tokenVersion")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: members.length,
            members
        });

    } catch (error) {
        console.error("GET MEMBERS:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch members"
        });
    }
};

// =====================================
// GET MEMBER BY ID
// Admin and Manager can view members.
// Member can view own profile.
// =====================================

export const getMemberById = async (req, res) => {
    try {
        const { id } = req.params;

        const isAdminOrManager =
            ["admin", "manager"].includes(req.user.role);

        if (
            !isAdminOrManager &&
            req.user.id !== id
        ) {
            return res.status(403).json({
                success: false,
                message: "You can only view your own profile"
            });
        }

        const member = await User.findById(id)
            .select("-password -tokenVersion");

        if (!member) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        return res.status(200).json({
            success: true,
            member
        });

    } catch (error) {
        console.error("GET MEMBER:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch user"
        });
    }
};

// =====================================
// ADD MEMBER
// Admin and Manager
// =====================================

export const addMember = async (req, res) => {
    try {
        if (!["admin", "manager"].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Only Admin or Manager can add members"
            });
        }

        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                success: false,
                message: "Name, email and password are required"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must contain at least 8 characters"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const member = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            password: hashedPassword,
            role: "member",
            isActive: true,
            tokenVersion: 0
        });

        await handleMemberChanged({
            actor: req.user,
            member,
            change: "added"
        });

        return res.status(201).json({
            success: true,
            message: "Member created successfully",
            member: {
                id: member._id,
                name: member.name,
                email: member.email,
                role: member.role
            }
        });

    } catch (error) {
        console.error("ADD MEMBER:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to create member"
        });
    }
};

// =====================================
// UPDATE MEMBER
// Admin and Manager can update member.
// Member can update own name.
// =====================================

export const updateMember = async (req, res) => {
    try {
        const { id } = req.params;

        const isAdminOrManager =
            ["admin", "manager"].includes(req.user.role);

        if (
            !isAdminOrManager &&
            req.user.id !== id
        ) {
            return res.status(403).json({
                success: false,
                message: "You can only update your own profile"
            });
        }

        const member = await User.findById(id);

        if (!member) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (
            !isAdminOrManager &&
            member.role !== "member"
        ) {
            return res.status(403).json({
                success: false,
                message: "Access denied"
            });
        }

        const wasActive = member.isActive;

        if (req.body.name !== undefined) {
            if (
                typeof req.body.name !== "string" ||
                req.body.name.trim().length < 2
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Name must contain at least 2 characters"
                });
            }

            member.name = req.body.name.trim();
        }

        if (isAdminOrManager && req.body.isActive !== undefined) {
            member.isActive = Boolean(req.body.isActive);

            if (!member.isActive) {
                member.tokenVersion =
                    (member.tokenVersion || 0) + 1;
            }
        }

        await member.save();

        if (isAdminOrManager) {
            await handleMemberChanged({
                actor: req.user,
                member,
                change:
                    wasActive && !member.isActive
                        ? "deactivated"
                        : "updated"
            });
        }

        return res.status(200).json({
            success: true,
            message: "User updated successfully",
            member: {
                id: member._id,
                name: member.name,
                email: member.email,
                role: member.role,
                isActive: member.isActive
            }
        });

    } catch (error) {
        console.error("UPDATE MEMBER:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update user"
        });
    }
};

// =====================================
// DEACTIVATE MEMBER
// Admin and Manager
// =====================================

export const removeMember = async (req, res) => {
    try {
        if (!["admin", "manager"].includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Access denied"
            });
        }

        const { id } = req.params;

        const member = await User.findById(id)
            .select("+tokenVersion");

        if (!member) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (member.role !== "member") {
            return res.status(403).json({
                success: false,
                message: "This endpoint only deactivates members"
            });
        }

        member.isActive = false;
        member.tokenVersion =
            (member.tokenVersion || 0) + 1;

        await member.save();

        await handleMemberChanged({
            actor: req.user,
            member,
            change: "deactivated"
        });

        return res.status(200).json({
            success: true,
            message: "Member deactivated successfully"
        });

    } catch (error) {
        console.error("REMOVE MEMBER:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to deactivate member"
        });
    }
};