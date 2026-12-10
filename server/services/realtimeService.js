import Notification from "../models/Notification.js";
import Activity from "../models/Activity.js";
import {
    emitToUser,
    emitToManagers,
    emitToAudience,
    disconnectUser
} from "../socket/index.js";

const idOf = (value) => {
    if (!value) return null;
    return String(value._id || value.id || value);
};

const unique = (list) => [...new Set(list.filter(Boolean))];

const plainTask = (task) =>
    typeof task?.toObject === "function" ? task.toObject() : task;

// Realtime errors must never break the main request.
const safely = (name, fn) => async (...args) => {
    try {
        await fn(...args);
    } catch (error) {
        console.error(`REALTIME ERROR (${name}):`, error);
    }
};

// ---------- Notifications ----------

const notifyUsers = async ({
    recipients = [],
    actor,
    type,
    title,
    message,
    task
}) => {
    const targets = unique(recipients.map(idOf)).filter(
        (id) => id !== idOf(actor)
    );

    await Promise.all(
        targets.map(async (userId) => {
            const created = await Notification.create({
                user: userId,
                type,
                title,
                message,
                task: task?._id || null,
                actor: idOf(actor)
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
                    actor: {
                        _id: idOf(actor),
                        name: actor.name
                    },
                    isRead: false,
                    createdAt: created.createdAt
                },
                unreadCount
            });
        })
    );
};

// ---------- Activity feed (managers only) ----------

const recordActivity = async ({
    actor,
    action,
    task,
    targetUser,
    message
}) => {
    const created = await Activity.create({
        actor: idOf(actor),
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
        actor: {
            _id: idOf(actor),
            name: actor.name,
            role: actor.role
        },
        createdAt: created.createdAt
    });
};

// ---------- Task events ----------

const taskAudience = (task, extraUserIds = []) => ({
    userIds: [
        idOf(task.createdBy),
        idOf(task.assignedTo),
        ...extraUserIds.map(idOf)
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

        if (assigneeId && assigneeId !== idOf(actor)) {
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
                assigneeName && assigneeId !== idOf(actor)
                    ? `${actor.name} created "${data.title}" and assigned it to ${assigneeName}`
                    : `${actor.name} created "${data.title}"`
        });
    }
);

export const handleTaskUpdated = safely(
    "taskUpdated",
    async ({ actor, before, after }) => {
        const data = plainTask(after);

        const beforeAssignee = idOf(before.assignedTo);
        const afterAssignee = idOf(data.assignedTo);

        const changed = {
            status: before.status !== data.status,
            priority: before.priority !== data.priority,
            assignee: beforeAssignee !== afterAssignee,
            details:
                before.title !== data.title ||
                before.description !== data.description ||
                String(before.dueDate || "") !==
                    String(data.dueDate ? new Date(data.dueDate).getTime() : "")
        };

        emitToAudience(
            taskAudience(data, [beforeAssignee]),
            "task:updated",
            data
        );

        const counterparties = [
            idOf(data.createdBy),
            afterAssignee
        ];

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

        emitToAudience(
            taskAudience(data),
            "task:deleted",
            {
                _id: data._id,
                title: data.title
            }
        );

        await notifyUsers({
            recipients: [
                idOf(data.createdBy),
                idOf(data.assignedTo)
            ],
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

// ---------- Member events ----------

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

            disconnectUser(idOf(member));
        }
    }
);