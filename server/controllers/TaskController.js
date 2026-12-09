import mongoose from "mongoose";
import Task from "../models/Task.js";
import User from "../models/User.js";
import {
    handleTaskCreated,
    handleTaskUpdated,
    handleTaskDeleted
} from "../services/realtimeService.js";

// =====================================
// ROLE CHECKS
// =====================================

const isManager = (user) => {
    return user?.role === "admin" || user?.role === "manager";
};

const getUserId = (user) => {
    return String(user.id);
};

// =====================================
// TASK ACCESS SCOPE
// =====================================

const getTaskScope = (user) => {
    if (isManager(user)) {
        return {};
    }

    return {
        $or: [
            { createdBy: user.id },
            { assignedTo: user.id }
        ]
    };
};

// =====================================
// VALIDATE TASK ID
// =====================================

const isValidTaskId = (id) => {
    return mongoose.isValidObjectId(id);
};

// =====================================
// VALIDATE TASK ASSIGNEE
// =====================================

const getActiveMemberAssignee = async (assignedTo) => {
    if (
        typeof assignedTo !== "string" ||
        !mongoose.isValidObjectId(assignedTo)
    ) {
        return null;
    }

    return User.findOne({
        _id: assignedTo,
        role: "member",
        isActive: true
    }).select("_id");
};

// =====================================
// CREATE TASK
// =====================================

export const createTask = async (req, res) => {
    try {
        const {
            title,
            description,
            status,
            priority,
            assignedTo,
            dueDate,
            attachments
        } = req.body;

        const manager = isManager(req.user);

        if (
            typeof title !== "string" ||
            !title.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Task title is required"
            });
        }

        // Members cannot assign tasks
        if (!manager && assignedTo) {
            return res.status(403).json({
                success: false,
                message: "Only managers can assign tasks"
            });
        }

        // Members can only create tasks for themselves.
        // Managers may assign to any active member (or leave unassigned).
        let assigneeId = manager ? null : getUserId(req.user);

        // Only managers can assign tasks
        if (manager && assignedTo) {
            const assignee =
                await getActiveMemberAssignee(assignedTo);

            if (!assignee) {
                return res.status(400).json({
                    success: false,
                    message: "Select a valid active member"
                });
            }

            assigneeId = assignee._id;
        }

        const task = await Task.create({
            title: title.trim(),
            description: description || "",
            status: status || "To Do",
            priority: priority || "Medium",
            assignedTo: assigneeId,
            dueDate: dueDate || null,
            attachments: Array.isArray(attachments)
                ? attachments
                : [],
            createdBy: getUserId(req.user)
        });

        const populatedTask = await Task.findById(task._id)
            .populate("assignedTo", "name email")
            .populate("createdBy", "name email");

        // REAL-TIME: live task + notification + activity
        await handleTaskCreated({
            actor: req.user,
            task: populatedTask
        });

        return res.status(201).json({
            success: true,
            message: "Task created successfully",
            task: populatedTask
        });

    } catch (error) {
        console.error("CREATE TASK ERROR:", error);

        if (
            error.name === "ValidationError" ||
            error.name === "CastError"
        ) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        return res.status(500).json({
            success: false,
            message: "Unable to create task"
        });
    }
};

// =====================================
// GET ALL ACCESSIBLE TASKS
// =====================================

export const getTasks = async (req, res) => {
    try {
        const tasks = await Task.find(
            getTaskScope(req.user)
        )
            .populate("assignedTo", "name email")
            .populate("createdBy", "name email")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: tasks.length,
            tasks
        });

    } catch (error) {
        console.error("GET TASKS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch tasks"
        });
    }
};

// =====================================
// GET SINGLE TASK
// =====================================

export const getTaskById = async (req, res) => {
    try {
        if (!isValidTaskId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid task ID"
            });
        }

        const task = await Task.findOne({
            _id: req.params.id,
            ...getTaskScope(req.user)
        })
            .populate("assignedTo", "name email")
            .populate("createdBy", "name email");

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Task not found or access denied"
            });
        }

        return res.status(200).json({
            success: true,
            task
        });

    } catch (error) {
        console.error("GET SINGLE TASK ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch task"
        });
    }
};

// =====================================
// UPDATE TASK
// =====================================

export const updateTask = async (req, res) => {
    try {
        if (!isValidTaskId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid task ID"
            });
        }

        const manager = isManager(req.user);
        const userId = getUserId(req.user);

        // Find task only within user's permitted scope
        const task = await Task.findOne({
            _id: req.params.id,
            ...getTaskScope(req.user)
        });

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Task not found or access denied"
            });
        }

        // Snapshot used to detect what changed (for real-time events)
        const before = {
            title: task.title,
            description: task.description,
            status: task.status,
            priority: task.priority,
            dueDate: task.dueDate ? task.dueDate.getTime() : "",
            assignedTo: task.assignedTo
                ? String(task.assignedTo)
                : null
        };

        const isCreator =
            String(task.createdBy) === userId;

        const isAssignee =
            String(task.assignedTo) === userId;

        // Members cannot change task assignment
        if (
            !manager &&
            Object.prototype.hasOwnProperty.call(
                req.body,
                "assignedTo"
            )
        ) {
            return res.status(403).json({
                success: false,
                message: "Only managers can assign tasks"
            });
        }

        // Members who are only assignees can update
        // status and priority, but not task details.
        if (!manager && !isCreator && !isAssignee) {
            return res.status(403).json({
                success: false,
                message: "You cannot update this task"
            });
        }

        // Basic fields available to Manager and Member
        const allowedFields = [
            "status",
            "priority"
        ];

        // Manager and task creator can edit details
        if (manager || isCreator) {
            allowedFields.push(
                "title",
                "description",
                "dueDate",
                "attachments"
            );
        }

        const updates = {};

        for (const field of allowedFields) {
            if (
                Object.prototype.hasOwnProperty.call(
                    req.body,
                    field
                )
            ) {
                updates[field] = req.body[field];
            }
        }

        // =====================================
        // MANAGER ASSIGNMENT / UNASSIGNMENT
        // =====================================

        if (
            manager &&
            Object.prototype.hasOwnProperty.call(
                req.body,
                "assignedTo"
            )
        ) {
            const assignedTo = req.body.assignedTo;

            // Manager can remove assignment
            if (
                assignedTo === null ||
                assignedTo === ""
            ) {
                updates.assignedTo = null;
            } else {
                const assignee =
                    await getActiveMemberAssignee(assignedTo);

                if (!assignee) {
                    return res.status(400).json({
                        success: false,
                        message: "Select a valid active member"
                    });
                }

                updates.assignedTo = assignee._id;
            }
        }

        // =====================================
        // VALIDATE TITLE
        // =====================================

        if (updates.title !== undefined) {
            if (
                typeof updates.title !== "string" ||
                !updates.title.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Task title cannot be empty"
                });
            }

            updates.title = updates.title.trim();
        }

        // =====================================
        // VALIDATE DESCRIPTION
        // =====================================

        if (
            updates.description !== undefined &&
            typeof updates.description !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid task description"
            });
        }

        // =====================================
        // VALIDATE ATTACHMENTS
        // =====================================

        if (
            updates.attachments !== undefined &&
            !Array.isArray(updates.attachments)
        ) {
            return res.status(400).json({
                success: false,
                message: "Attachments must be an array"
            });
        }

        // =====================================
        // CHECK EMPTY UPDATE
        // =====================================

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No permitted fields provided for update"
            });
        }

        // =====================================
        // SAVE UPDATE
        // =====================================

        const updatedTask = await Task.findByIdAndUpdate(
            task._id,
            {
                $set: updates
            },
            {
                new: true,
                runValidators: true
            }
        )
            .populate("assignedTo", "name email")
            .populate("createdBy", "name email");

        if (!updatedTask) {
            return res.status(404).json({
                success: false,
                message: "Task no longer exists"
            });
        }

        // REAL-TIME: live task + notification + activity
        await handleTaskUpdated({
            actor: req.user,
            before,
            after: updatedTask
        });

        return res.status(200).json({
            success: true,
            message: "Task updated successfully",
            task: updatedTask
        });

    } catch (error) {
        console.error("UPDATE TASK ERROR:", error);

        if (
            error.name === "ValidationError" ||
            error.name === "CastError"
        ) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        return res.status(500).json({
            success: false,
            message: "Unable to update task"
        });
    }
};

// =====================================
// DELETE TASK
// =====================================

export const deleteTask = async (req, res) => {
    try {
        if (!isValidTaskId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid task ID"
            });
        }

        const manager = isManager(req.user);

        // Manager can delete any task.
        // Member can delete only their own created task.
        const deleteScope = manager
            ? {}
            : {
                createdBy: getUserId(req.user)
            };

        const task = await Task.findOneAndDelete({
            _id: req.params.id,
            ...deleteScope
        });

        if (!task) {
            return res.status(404).json({
                success: false,
                message: "Task not found or you cannot delete this task"
            });
        }

        // REAL-TIME: live removal + notification + activity
        await handleTaskDeleted({
            actor: req.user,
            task
        });

        return res.status(200).json({
            success: true,
            message: "Task deleted successfully"
        });

    } catch (error) {
        console.error("DELETE TASK ERROR:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to delete task"
        });
    }
};