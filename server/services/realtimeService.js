import Notification from "../models/Notification.js";
import Activity from "../models/Activity.js";
import {
    emitToUser,
    emitToManagers,
    emitToAudience,
    disconnectUser
} from "../socket/index.js";

// =====================================
// HELPERS
// =====================================

const idOf = (value) => {
    if (!value) return null;
    return String(value._id || value.id || value);
};

const unique = (list) => [...new Set(list.filter(Boolean))];

const plainTask = (task) =>
    typeof task?.toObject === "function" ? task.toObject() : task;

// Realtime must NEVER break the real request.
const safely = (name, fn) => async (...args) => {
    try {
        await fn(...args);
    } catch (error) {
        console.error(`REALTIME ERROR (${name}):`, error);
    }
};

// =====================================
// NOTIFICATIONS (saved in DB + pushed live)
// =====================================

const notifyUsers = async ({
    recipients,
    actor,
    type,
    title,
    message,
    task
}) => {
    const targets = unique(recipients.map(idOf)).filter(
        (id) => id !== actor.id
    );

    await Promise.all(
        targets.map(async (userId) => {
            const created = await Notification.create({
                user: userId,
                type,
                title,
                message,
                task: task?._id || null,
                actor: actor.id
            });

            const unreadCount = await Notification.countDocuments({
                user: userId,
                isRead: false
            });

            emitToUser(userId, "notification:new", {
                notification: {
                    _id: created._id,
                    type,
                    title,
                    message,
                    task: task?._id || null,
                    actor: { _id: actor.id, name: actor.name },
                    isRead: false,
                    createdAt: created.createdAt
                },
                unreadCount
            });
        })
    );
};

// =====================================
// ACTIVITY FEED (managers only)
// =====================================

const recordActivity = async ({
    actor,
    action,
    task,
    targetUser,
    message
}) => {
    const created = await Activity.create({
        actor: actor.id,
        action,
        taskId: task?._id || null,
        taskTitle: task?.title || "",
        targetUser: idOf(targetUser),
        message
    });

    emitToManagers("activity:new", {
        _id: created._id,
        action,
        taskId: task?._id || null,
        taskTitle: task?.title || "",
        message,
        actor: { _id: actor.id, name: actor.name, role: actor.role },
        createdAt: created.createdAt
    });
};

// =====================================
// TASK EVENTS
// =====================================

// Who may see a task: its creator, its assignee, and all managers.
const taskAudience = (task, extraUserIds = []) => ({
    userIds: [
        idOf(task.createdBy),
        idOf(task.assignedTo),
        ...extraUserIds
    ],
    managers: true
});

export const handleTaskCreated = safely(
    "taskCreated",
    async ({ actor, task }) => {
        const data = plainTask(task);

        emitToAudience(taskAudience(data), "task:created", data);

        const assigneeId = idOf(data.assignedTo);
        const assigneeName = data.assignedTo?.name;

        if (assigneeId && assigneeId !== actor.id) {
            await notifyUsers({
                recipients: [assigneeId],
                actor,
                type: "task_assigned",
                title: "New task assigned to you",
                message: `${actor.name} assigned you "${data.title}"`,
                task: data
            });
        }

        await recordActivity({
            actor,
            action: "task_created",
            task: data,
            targetUser: assigneeId,
            message:
                assigneeName && assigneeId !== actor.id
                    ? `${actor.name} created "${data.title}" and assigned it to ${assigneeName}`
                    : `${actor.name} created "${data.title}"`
        });
    }
);

export const handleTaskUpdated = safely(
    "taskUpdated",
    async ({ actor, before, after }) => {
        const data = plainTask(after);

        const beforeAssignee = before.assignedTo || null;
        const afterAssignee = idOf(data.assignedTo);

        const changed = {
            status: before.status !== data.status,
            priority: before.priority !== data.priority,
            assignee: (beforeAssignee || "") !== (afterAssignee || ""),
            details:
                before.title !== data.title ||
                before.description !== data.description ||
                String(before.dueDate || "") !==
                    String(data.dueDate ? new Date(data.dueDate).getTime() : "")
        };

        // 1) Live task update (previous assignee is included so the
        //    task disappears from their list after reassignment)
        emitToAudience(
            taskAudience(data, [beforeAssignee]),
            "task:updated",
            data
        );

        const counterparties = [idOf(data.createdBy), afterAssignee];

        // 2) Assignment notifications
        if (changed.assignee) {
            if (afterAssignee) {
                await notifyUsers({
                    recipients: [afterAssignee],
                    actor,
                    type: "task_assigned",
                    title: "New task assigned to you",
                    message: `${actor.name} assigned you "${data.title}"`,
                    task: data
                });
            }

            if (beforeAssignee) {
                await notifyUsers({
                    recipients: [beforeAssignee],
                    actor,
                    type: "task_unassigned",
                    title: "Task removed from you",
                    message: `${actor.name} unassigned you from "${data.title}"`,
                    task: data
                });
            }

            await recordActivity({
                actor,
                action: "task_assigned",
                task: data,
                targetUser: afterAssignee,
                message: afterAssignee
                    ? `${actor.name} assigned "${data.title}" to ${data.assignedTo?.name || "a member"}`
                    : `${actor.name} unassigned "${data.title}"`
            });
        }

        // 3) Status
        if (changed.status) {
            await notifyUsers({
                recipients: counterparties.filter(
                    (id) => !(changed.assignee && id === afterAssignee)
                ),
                actor,
                type: "task_status_changed",
                title: "Task status changed",
                message: `${actor.name} moved "${data.title}" from ${before.status} to ${data.status}`,
                task: data
            });

            await recordActivity({
                actor,
                action: "task_status_changed",
                task: data,
                message: `${actor.name} moved "${data.title}" from ${before.status} to ${data.status}`
            });
        }

        // 4) Priority
        if (changed.priority) {
            await notifyUsers({
                recipients: counterparties.filter(
                    (id) => !(changed.assignee && id === afterAssignee)
                ),
                actor,
                type: "task_priority_changed",
                title: "Task priority changed",
                message: `${actor.name} changed priority of "${data.title}" to ${data.priority}`,
                task: data
            });

            await recordActivity({
                actor,
                action: "task_priority_changed",
                task: data,
                message: `${actor.name} changed priority of "${data.title}" from ${before.priority} to ${data.priority}`
            });
        }

        // 5) Plain edits (title / description / due date)
        if (changed.details && !changed.assignee) {
            await notifyUsers({
                recipients: counterparties,
                actor,
                type: "task_updated",
                title: "Task updated",
                message: `${actor.name} edited "${data.title}"`,
                task: data
            });

            await recordActivity({
                actor,
                action: "task_updated",
                task: data,
                message: `${actor.name} edited "${data.title}"`
            });
        }
    }
);

export const handleTaskDeleted = safely(
    "taskDeleted",
    async ({ actor, task }) => {
        const data = plainTask(task);

        emitToAudience(taskAudience(data), "task:deleted", {
            _id: data._id,
            title: data.title
        });

        await notifyUsers({
            recipients: [idOf(data.createdBy), idOf(data.assignedTo)],
            actor,
            type: "task_deleted",
            title: "Task deleted",
            message: `${actor.name} deleted "${data.title}"`,
            task: null
        });

        await recordActivity({
            actor,
            action: "task_deleted",
            task: data,
            message: `${actor.name} deleted "${data.title}"`
        });
    }
);

// =====================================
// MEMBER EVENTS (managers only)
// =====================================

export const handleMemberChanged = safely(
    "memberChanged",
    async ({ actor, member, change }) => {
        emitToManagers("members:changed", {
            change,
            memberId: idOf(member)
        });

        if (change === "added") {
            await recordActivity({
                actor,
                action: "member_added",
                targetUser: idOf(member),
                message: `${actor.name} added member ${member.name}`
            });
        }

        if (change === "deactivated") {
            await recordActivity({
                actor,
                action: "member_deactivated",
                targetUser: idOf(member),
                message: `${actor.name} deactivated member ${member.name}`
            });

            // Kick them out of any open socket immediately
            disconnectUser(idOf(member));
        }
    }
);