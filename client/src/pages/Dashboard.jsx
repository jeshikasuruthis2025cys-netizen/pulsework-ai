import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
    LayoutDashboard,
    CheckSquare,
    Users,
    ShieldCheck,
    BarChart3,
    UserCircle,
    LogOut,
    Plus,
    Search,
    Clock,
    CircleCheck,
    CircleAlert,
    Trash2,
    Pencil,
    X,
    Menu,
    ChevronDown,
    RefreshCw,
    CalendarDays,
    ClipboardList,
    UserPlus,
    Activity,
    Filter,
    Bot,
    Paperclip,
    FolderUp
} from "lucide-react";

import api from "../services/api";
import { useAuth } from "../App";
import AIChatbox from "../components/AIChatbox";
import NotificationBell from "../components/NotificationBell";
import ActivityFeed from "../components/ActivityFeed";
import useSocket from "../hooks/useSocket";

import "./Dashboard.css";
import "../components/Realtime.css";

// ========================================
// HELPERS
// ========================================

const getId = (value) => {
    if (!value) return "";
    return String(value._id || value.id || value);
};

const getErrorMessage = (error) => {
    return (
        error?.response?.data?.message ||
        error?.message ||
        "Something went wrong."
    );
};

const formatDate = (date) => {
    if (!date) return "No deadline";

    return new Date(date).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
};

const initialTaskForm = {
    title: "",
    description: "",
    priority: "Medium",
    status: "To Do",
    assignedTo: "",
    dueDate: ""
};

// ========================================
// DASHBOARD COMPONENT
// ========================================

export default function Dashboard() {
    const navigate = useNavigate();

    const auth = useAuth();

    const user = auth?.user;

    const logout = auth?.logout;

    const [activePage, setActivePage] = useState("overview");

    const [tasks, setTasks] = useState([]);
    const [members, setMembers] = useState([]);
    const [privilegedUsers, setPrivilegedUsers] = useState([]);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("All");
    const [priorityFilter, setPriorityFilter] = useState("All");

    const [sidebarOpen, setSidebarOpen] = useState(false);

    const [showTaskModal, setShowTaskModal] = useState(false);
    const [showMemberModal, setShowMemberModal] = useState(false);
    const [showAdminModal, setShowAdminModal] = useState(false);

    const [editingTask, setEditingTask] = useState(null);
    const [editingUser, setEditingUser] = useState(null);

    const [taskForm, setTaskForm] = useState(initialTaskForm);
    const [selectedTaskFiles, setSelectedTaskFiles] = useState([]);

    const [memberForm, setMemberForm] = useState({
        name: "",
        email: "",
        password: ""
    });

    const [adminForm, setAdminForm] = useState({
        name: "",
        email: "",
        password: "",
        role: "manager"
    });

    const [profileForm, setProfileForm] = useState({
        name: user?.name || ""
    });

    // ========================================
    // ROLE PERMISSIONS
    // ========================================

    const role = user?.role || "member";

    const isAdmin = role === "admin";
    const isManager = role === "manager";
    const isMember = role === "member";

    const hasManagementAccess = isAdmin || isManager;

    const currentUserId = getId(user);

    const isTaskCreator = (task) => {
        return getId(task.createdBy) === currentUserId;
    };

    const isTaskAssignee = (task) => {
        return getId(task.assignedTo) === currentUserId;
    };

    const canEditTask = (task) => {
        return hasManagementAccess || isTaskCreator(task);
    };

    const canDeleteTask = (task) => {
        return hasManagementAccess || isTaskCreator(task);
    };

    const canUpdateTask = (task) => {
        return (
            hasManagementAccess ||
            isTaskCreator(task) ||
            isTaskAssignee(task)
        );
    };

    // ========================================
    // NOTIFICATIONS
    // ========================================

    const showMessage = (message, type = "success") => {
        if (type === "error") {
            setError(message);
            setSuccess("");
        } else {
            setSuccess(message);
            setError("");
        }

        setTimeout(() => {
            setError("");
            setSuccess("");
        }, 4000);
    };

    const addTaskFiles = (fileList) => {
        const files = Array.from(fileList || []);
        const maxFileSize = 10 * 1024 * 1024;

        if (selectedTaskFiles.length + files.length > 20) {
            showMessage("You can attach up to 20 files to a task.", "error");
            return;
        }

        if (files.some((file) => file.size > maxFileSize)) {
            showMessage("Each file must be 10 MB or smaller.", "error");
            return;
        }

        setSelectedTaskFiles((currentFiles) => [...currentFiles, ...files]);
    };

    // ========================================
    // LOAD TASKS
    // ========================================

    const fetchTasks = async () => {
        try {
            const response = await api.get("/tasks");

            const data = response.data;

            setTasks(
                Array.isArray(data)
                    ? data
                    : data.tasks || []
            );
        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        }
    };

    // ========================================
    // LOAD MEMBERS
    // ========================================

    const fetchMembers = async () => {
        if (!hasManagementAccess) return;

        try {
            const response = await api.get("/members");

            const data = response.data;

            setMembers(
                Array.isArray(data)
                    ? data
                    : data.members || []
            );
        } catch (error) {
            console.error("Members loading error:", error);
        }
    };

    // ========================================
    // LOAD ADMIN / MANAGER USERS
    // ========================================

    const fetchPrivilegedUsers = async () => {
        if (!isAdmin) return;

        try {
            const response = await api.get("/admin/users");

            setPrivilegedUsers(
                response.data.users || []
            );
        } catch (error) {
            console.error("Admin users loading error:", error);
        }
    };

    // ========================================
    // REAL-TIME STATE (Socket.IO)
    // ========================================

    const { socket, connected } = useSocket(Boolean(user));

    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [activities, setActivities] = useState([]);
    const [onlineUsers, setOnlineUsers] = useState([]);
    const [liveToast, setLiveToast] = useState(null);
    const [flashIds, setFlashIds] = useState([]);

    const toastTimer = useRef(null);
    const hasConnectedOnce = useRef(false);

    const showLiveToast = (notification) => {
        setLiveToast({
            title: notification.title,
            message: notification.message
        });

        clearTimeout(toastTimer.current);

        toastTimer.current = setTimeout(
            () => setLiveToast(null),
            5000
        );
    };

    const flashTask = (taskId) => {
        setFlashIds((current) => [...current, taskId]);

        setTimeout(() => {
            setFlashIds((current) =>
                current.filter((id) => id !== taskId)
            );
        }, 2300);
    };

    // ========================================
    // LOAD NOTIFICATIONS
    // ========================================

    const fetchNotifications = async () => {
        try {
            const response = await api.get("/notifications");

            setNotifications(response.data.notifications || []);
            setUnreadCount(response.data.unreadCount || 0);
        } catch (error) {
            console.error("Notifications loading error:", error);
        }
    };

    // ========================================
    // LOAD TEAM ACTIVITY (managers only)
    // ========================================

    const fetchActivity = async () => {
        if (!hasManagementAccess) return;

        try {
            const response = await api.get("/activity");

            setActivities(response.data.activities || []);
        } catch (error) {
            console.error("Activity loading error:", error);
        }
    };

    // ========================================
    // LOAD DASHBOARD DATA
    // ========================================

    const loadDashboard = async () => {
        setLoading(true);

        await Promise.all([
            fetchTasks(),
            fetchMembers(),
            fetchPrivilegedUsers(),
            fetchNotifications(),
            fetchActivity()
        ]);

        setLoading(false);
    };

    useEffect(() => {
        if (!user) {
            navigate("/login");
            return;
        }

        loadDashboard();

        setProfileForm({
            name: user.name || ""
        });

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?._id, user?.id, user?.role]);

    // ========================================
    // SOCKET.IO LISTENERS
    // ========================================

    useEffect(() => {
        if (!socket) return undefined;

        // Add / replace a task, or remove it if this user may no
        // longer see it (e.g. it was reassigned to someone else).
        const upsertTask = (task) => {
            if (!task?._id) return;

            const canSee =
                hasManagementAccess ||
                getId(task.createdBy) === currentUserId ||
                getId(task.assignedTo) === currentUserId;

            setTasks((current) => {
                const exists = current.some(
                    (item) => item._id === task._id
                );

                if (!canSee) {
                    return current.filter(
                        (item) => item._id !== task._id
                    );
                }

                return exists
                    ? current.map((item) =>
                        item._id === task._id ? task : item
                    )
                    : [task, ...current];
            });

            if (canSee) flashTask(task._id);
        };

        const onTaskDeleted = ({ _id }) => {
            setTasks((current) =>
                current.filter((item) => item._id !== _id)
            );
        };

        const onNotification = ({ notification, unreadCount: count }) => {
            setNotifications((current) => [
                notification,
                ...current.filter((item) => item._id !== notification._id)
            ].slice(0, 50));

            setUnreadCount(count);
            showLiveToast(notification);
        };

        const onNotificationSync = ({ unreadCount: count }) => {
            setUnreadCount(count);

            // keep the dropdown consistent when read on another tab
            fetchNotifications();
        };

        const onActivity = (activity) => {
            setActivities((current) => [
                activity,
                ...current.filter((item) => item._id !== activity._id)
            ].slice(0, 100));
        };

        const onPresenceList = (list) => setOnlineUsers(list);

        const onPresenceUpdate = (person) => {
            setOnlineUsers((current) => {
                const rest = current.filter(
                    (item) => item.id !== person.id
                );

                return person.online
                    ? [...rest, {
                        id: person.id,
                        name: person.name,
                        role: person.role
                    }]
                    : rest;
            });
        };

        // After a network drop, re-sync anything we missed.
        const onConnect = () => {
            if (hasConnectedOnce.current) {
                fetchTasks();
                fetchNotifications();
                fetchActivity();
                fetchMembers();
            }

            hasConnectedOnce.current = true;
        };

        socket.on("connect", onConnect);
        socket.on("task:created", upsertTask);
        socket.on("task:updated", upsertTask);
        socket.on("task:deleted", onTaskDeleted);
        socket.on("notification:new", onNotification);
        socket.on("notification:sync", onNotificationSync);
        socket.on("activity:new", onActivity);
        socket.on("presence:list", onPresenceList);
        socket.on("presence:update", onPresenceUpdate);
        socket.on("members:changed", fetchMembers);

        return () => {
            socket.off("connect", onConnect);
            socket.off("task:created", upsertTask);
            socket.off("task:updated", upsertTask);
            socket.off("task:deleted", onTaskDeleted);
            socket.off("notification:new", onNotification);
            socket.off("notification:sync", onNotificationSync);
            socket.off("activity:new", onActivity);
            socket.off("presence:list", onPresenceList);
            socket.off("presence:update", onPresenceUpdate);
            socket.off("members:changed", fetchMembers);
        };

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [socket, hasManagementAccess, currentUserId]);

    // ========================================
    // NOTIFICATION ACTIONS
    // ========================================

    const handleNotificationClick = async (notification) => {
        setActivePage("tasks");

        if (notification.isRead) return;

        // instant UI update, server confirms below
        setNotifications((current) =>
            current.map((item) =>
                item._id === notification._id
                    ? { ...item, isRead: true }
                    : item
            )
        );

        setUnreadCount((count) => Math.max(0, count - 1));

        try {
            const response = await api.patch(
                `/notifications/${notification._id}/read`
            );

            setUnreadCount(response.data.unreadCount);
        } catch {
            fetchNotifications();
        }
    };

    const markAllNotificationsRead = async () => {
        setNotifications((current) =>
            current.map((item) => ({ ...item, isRead: true }))
        );

        setUnreadCount(0);

        try {
            await api.patch("/notifications/read-all");
        } catch {
            fetchNotifications();
        }
    };

    // ========================================
    // FILTER TASKS
    // ========================================

    const filteredTasks = useMemo(() => {
        return tasks.filter((task) => {
            const matchesSearch =
                task.title?.toLowerCase().includes(search.toLowerCase()) ||
                task.description?.toLowerCase().includes(search.toLowerCase());

            const matchesStatus =
                statusFilter === "All" ||
                task.status === statusFilter;

            const matchesPriority =
                priorityFilter === "All" ||
                task.priority === priorityFilter;

            return (
                matchesSearch &&
                matchesStatus &&
                matchesPriority
            );
        });
    }, [tasks, search, statusFilter, priorityFilter]);

    // ========================================
    // ANALYTICS
    // ========================================

    const totalTasks = tasks.length;

    const completedTasks = tasks.filter(
        (task) => task.status === "Completed"
    ).length;

    const pendingTasks = tasks.filter(
        (task) => task.status === "To Do"
    ).length;

    const inProgressTasks = tasks.filter(
        (task) => task.status === "In Progress"
    ).length;

    const completionRate = totalTasks
        ? Math.round((completedTasks / totalTasks) * 100)
        : 0;

    // ========================================
    // OPEN CREATE TASK
    // ========================================

    const openCreateTask = () => {
        setEditingTask(null);
        setTaskForm(initialTaskForm);
        setSelectedTaskFiles([]);
        setShowTaskModal(true);
    };

    // ========================================
    // OPEN EDIT TASK
    // ========================================

    const openEditTask = (task) => {
        if (!canEditTask(task)) {
            showMessage("You cannot edit this task.", "error");
            return;
        }

        setEditingTask(task);

        setTaskForm({
            title: task.title || "",
            description: task.description || "",
            priority: task.priority || "Medium",
            status: task.status || "To Do",
            assignedTo: getId(task.assignedTo),
            dueDate: task.dueDate
                ? new Date(task.dueDate).toISOString().slice(0, 10)
                : ""
        });
        setSelectedTaskFiles([]);

        setShowTaskModal(true);
    };

    // ========================================
    // SAVE TASK
    // ========================================

    const saveTask = async (event) => {
        event.preventDefault();

        if (!taskForm.title.trim()) {
            showMessage("Task title is required.", "error");
            return;
        }

        setSaving(true);

        try {
            const taskData = {
                title: taskForm.title.trim(),
                description: taskForm.description.trim(),
                priority: taskForm.priority,
                status: taskForm.status,
                dueDate: taskForm.dueDate || null
            };

            if (hasManagementAccess) {
                taskData.assignedTo = taskForm.assignedTo || null;
            }

            if (editingTask) {
                await api.put(
                    `/tasks/${editingTask._id}`,
                    taskData
                );

                showMessage("Task updated successfully.");
            } else {
                if (selectedTaskFiles.length > 0) {
                    const formData = new FormData();
                    const folderPaths = selectedTaskFiles.map(
                        (file) => file.webkitRelativePath || ""
                    );

                    selectedTaskFiles.forEach((file) => {
                        formData.append("files", file);
                    });
                    formData.append("folderPaths", JSON.stringify(folderPaths));

                    const uploadResponse = await api.post("/upload", formData);
                    taskData.attachments = uploadResponse.data.files.map(
                        (file) => ({
                            fileName: file.fileName,
                            folderPath: file.folderPath,
                            fileUrl: file.fileUrl,
                            publicId: file.publicId,
                            fileType: file.fileType,
                            format: file.format
                        })
                    );
                }

                await api.post("/tasks", taskData);

                showMessage("Task created successfully.");
            }

            setShowTaskModal(false);
            setEditingTask(null);
            setTaskForm(initialTaskForm);
            setSelectedTaskFiles([]);

            await fetchTasks();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        } finally {
            setSaving(false);
        }
    };

    // ========================================
    // UPDATE TASK STATUS
    // ========================================

    const updateTaskStatus = async (task, status) => {
        if (!canUpdateTask(task)) return;

        try {
            await api.put(`/tasks/${task._id}`, {
                status
            });

            showMessage("Task status updated.");
            await fetchTasks();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        }
    };

    // ========================================
    // UPDATE TASK PRIORITY
    // ========================================

    const updateTaskPriority = async (task, priority) => {
        if (!canUpdateTask(task)) return;

        try {
            await api.put(`/tasks/${task._id}`, {
                priority
            });

            showMessage("Task priority updated.");
            await fetchTasks();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        }
    };

    // ========================================
    // DELETE TASK
    // ========================================

    const deleteTask = async (task) => {
        if (!canDeleteTask(task)) {
            showMessage("You cannot delete this task.", "error");
            return;
        }

        const confirmed = window.confirm(
            `Delete task "${task.title}"?`
        );

        if (!confirmed) return;

        try {
            await api.delete(`/tasks/${task._id}`);

            showMessage("Task deleted successfully.");

            await fetchTasks();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        }
    };

    // ========================================
    // CREATE MEMBER
    // ========================================

    const createMember = async (event) => {
        event.preventDefault();

        if (!hasManagementAccess) return;

        setSaving(true);

        try {
            await api.post("/members", memberForm);

            showMessage("Member created successfully.");

            setMemberForm({
                name: "",
                email: "",
                password: ""
            });

            setShowMemberModal(false);

            await fetchMembers();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        } finally {
            setSaving(false);
        }
    };

    // ========================================
    // DEACTIVATE MEMBER
    // ========================================

    const deactivateMember = async (member) => {
        if (!hasManagementAccess) return;

        if (!window.confirm(`Deactivate ${member.name}?`)) {
            return;
        }

        try {
            await api.delete(`/members/${member._id}`);

            showMessage("Member deactivated.");

            await fetchMembers();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        }
    };

    // ========================================
    // CREATE ADMIN / MANAGER
    // ========================================

    const createPrivilegedUser = async (event) => {
        event.preventDefault();

        if (!isAdmin) return;

        setSaving(true);

        try {
            await api.post("/admin/users", adminForm);

            showMessage(
                `${adminForm.role} account created successfully.`
            );

            setAdminForm({
                name: "",
                email: "",
                password: "",
                role: "manager"
            });

            setShowAdminModal(false);

            await fetchPrivilegedUsers();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        } finally {
            setSaving(false);
        }
    };

    // ========================================
    // DEACTIVATE ADMIN / MANAGER
    // ========================================

    const deactivatePrivilegedUser = async (account) => {
        if (!isAdmin) return;

        if (
            !window.confirm(
                `Deactivate ${account.name}'s account?`
            )
        ) {
            return;
        }

        try {
            await api.delete(`/admin/users/${account._id}`);

            showMessage("Account deactivated.");

            await fetchPrivilegedUsers();

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        }
    };

    // ========================================
    // UPDATE PROFILE
    // ========================================

    const updateProfile = async (event) => {
        event.preventDefault();

        try {
            await api.put(`/members/${currentUserId}`, {
                name: profileForm.name
            });

            showMessage("Profile updated successfully.");

        } catch (error) {
            showMessage(getErrorMessage(error), "error");
        }
    };

    // ========================================
    // LOGOUT
    // ========================================

    const handleLogout = async () => {
        try {
            if (typeof logout === "function") {
                await logout();
            } else {
                await api.post("/auth/logout");
            }
        } catch (error) {
            console.error("Logout error:", error);
        }

        navigate("/login");
    };

    // ========================================
    // SIDEBAR NAVIGATION
    // ========================================

    const navigationItems = [
        {
            id: "overview",
            label: "Overview",
            icon: LayoutDashboard
        },
        {
            id: "tasks",
            label: "Tasks",
            icon: CheckSquare
        },
        {
            id: "ai-assistant",
            label: "AI Assistant",
            icon: Bot
        },
        ...(hasManagementAccess
            ? [{
                id: "members",
                label: "Members",
                icon: Users
            }]
            : []),
        ...(isAdmin
            ? [{
                id: "administration",
                label: "Administration",
                icon: ShieldCheck
            }]
            : []),
        ...(hasManagementAccess
            ? [{
                id: "analytics",
                label: "Analytics",
                icon: BarChart3
            }]
            : []),
        ...(hasManagementAccess
            ? [{
                id: "activity",
                label: "Team Activity",
                icon: Activity
            }]
            : []),
        {
            id: "profile",
            label: "My Profile",
            icon: UserCircle
        }
    ];

    const changePage = (page) => {
        setActivePage(page);
        setSidebarOpen(false);
    };

    // ========================================
    // LOADING SCREEN
    // ========================================

    if (loading) {
        return (
            <div className="dashboard-loading">
                <RefreshCw className="spin-icon" size={30} />
                <p>Loading PulseWorks AI...</p>
            </div>
        );
    }

    // ========================================
    // TASK CARD
    // ========================================

    const renderTaskCard = (task) => (
        <article
        className={`task-card ${flashIds.includes(task._id) ? "task-flash" : ""}`}
        key={task._id}
    >
            <div className="task-card-top">
                <div>
                    <span className={`priority-badge ${task.priority?.toLowerCase()}`}>
                        {task.priority}
                    </span>

                    <span className={`status-badge ${task.status?.toLowerCase().replaceAll(" ", "-")}`}>
                        {task.status}
                    </span>
                </div>

                <div className="task-card-actions">
                    {canEditTask(task) && (
                        <button
                            className="icon-button"
                            onClick={() => openEditTask(task)}
                            title="Edit task"
                        >
                            <Pencil size={17} />
                        </button>
                    )}

                    {canDeleteTask(task) && (
                        <button
                            className="icon-button delete-icon"
                            onClick={() => deleteTask(task)}
                            title="Delete task"
                        >
                            <Trash2 size={17} />
                        </button>
                    )}
                </div>
            </div>

            <h3>{task.title}</h3>

            <p className="task-description">
                {task.description || "No description provided."}
            </p>

            <div className="task-details">
                <span>
                    <CalendarDays size={15} />
                    {formatDate(task.dueDate)}
                </span>

                <span>
                    <Users size={15} />
                    {task.assignedTo?.name || "Unassigned"}
                </span>
            </div>

            {task.attachments?.length > 0 && (
                <div className="task-attachments">
                    {task.attachments.map((attachment) => (
                        <a
                            key={attachment._id || attachment.fileUrl}
                            href={attachment.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="task-attachment-link"
                        >
                            <Paperclip size={14} />
                            <span>
                                {attachment.folderPath
                                    ? `${attachment.folderPath}/${attachment.fileName}`
                                    : attachment.fileName}
                            </span>
                        </a>
                    ))}
                </div>
            )}

            {canUpdateTask(task) && (
                <div className="task-controls">
                    <label>
                        Status
                        <select
                            value={task.status}
                            onChange={(e) =>
                                updateTaskStatus(task, e.target.value)
                            }
                        >
                            <option value="To Do">To Do</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                        </select>
                    </label>

                    <label>
                        Priority
                        <select
                            value={task.priority}
                            onChange={(e) =>
                                updateTaskPriority(task, e.target.value)
                            }
                        >
                            <option value="Low">Low</option>
                            <option value="Medium">Medium</option>
                            <option value="High">High</option>
                        </select>
                    </label>
                </div>
            )}

            <div className="task-footer">
                <span>
                    Created by: {task.createdBy?.name || "You"}
                </span>
            </div>
        </article>
    );

    // ========================================
    // MAIN CONTENT
    // ========================================

    return (
        <div className="dashboard-layout">

            {/* SIDEBAR */}

            <aside className={`dashboard-sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>

                <div className="dashboard-brand">
                    <div className="brand-logo">
                        <Activity size={23} />
                    </div>

                    <div>
                        <h2>PulseWorks</h2>
                        <span>AI Workspace</span>
                    </div>

                    <button
                        className="mobile-close"
                        onClick={() => setSidebarOpen(false)}
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="workspace-label">
                    WORKSPACE
                </div>

                <nav className="sidebar-navigation">
                    {navigationItems.map((item) => {
                        const Icon = item.icon;

                        return (
                            <button
                                key={item.id}
                                className={`sidebar-link ${activePage === item.id ? "active" : ""}`}
                                onClick={() => changePage(item.id)}
                            >
                                <Icon size={19} />
                                <span>{item.label}</span>
                            </button>
                        );
                    })}
                </nav>

                <div className="sidebar-bottom">
                    <div className="sidebar-user">
                        <div className="user-avatar">
                            {user?.name?.charAt(0)?.toUpperCase() || "U"}
                        </div>

                        <div className="sidebar-user-info">
                            <strong>{user?.name}</strong>
                            <span>{role}</span>
                        </div>
                    </div>

                    <button
                        className="sidebar-logout"
                        onClick={handleLogout}
                    >
                        <LogOut size={18} />
                        Logout
                    </button>
                </div>
            </aside>

            {/* MOBILE OVERLAY */}

            {sidebarOpen && (
                <div
                    className="sidebar-overlay"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* MAIN */}

            <main className="dashboard-main">

                {/* HEADER */}

                <header className="dashboard-header">

                    <div className="header-left">
                        <button
                            className="mobile-menu"
                            onClick={() => setSidebarOpen(true)}
                        >
                            <Menu size={23} />
                        </button>

                        <div>
                            <span className="header-date">
                                PULSEWORKS AI WORKSPACE
                            </span>

                            <h1>
                                {activePage === "overview"
                                    ? "Dashboard"
                                    : navigationItems.find(
                                        (item) => item.id === activePage
                                    )?.label}
                            </h1>
                        </div>
                    </div>

                    <div className="header-right">
                        <span
                            className={`rt-live rt-header-live ${connected ? "on" : "off"}`}
                            title={connected ? "Real-time connected" : "Reconnecting..."}
                        >
                            <span className="rt-live-dot" />
                            {connected ? "Live" : "Offline"}
                        </span>

                        <NotificationBell
                            notifications={notifications}
                            unreadCount={unreadCount}
                            onItemClick={handleNotificationClick}
                            onMarkAllRead={markAllNotificationsRead}
                        />

                        <button
                            className="refresh-button"
                            onClick={loadDashboard}
                            title="Refresh dashboard"
                        >
                            <RefreshCw size={17} />
                        </button>

                        <div className="header-profile">
                            <div className="user-avatar">
                                {user?.name?.charAt(0)?.toUpperCase() || "U"}
                            </div>

                            <div>
                                <strong>{user?.name}</strong>
                                <span>{role}</span>
                            </div>
                        </div>
                    </div>

                </header>

                {/* ALERTS */}

                {error && (
                    <div className="dashboard-alert error-alert">
                        <CircleAlert size={18} />
                        {error}
                        <button onClick={() => setError("")}>
                            <X size={16} />
                        </button>
                    </div>
                )}

                {success && (
                    <div className="dashboard-alert success-alert">
                        <CircleCheck size={18} />
                        {success}
                        <button onClick={() => setSuccess("")}>
                            <X size={16} />
                        </button>
                    </div>
                )}

                {/* OVERVIEW */}

                {activePage === "overview" && (
                    <section className="dashboard-content">

                        <div className="welcome-banner">
                            <div>
                                <span>WELCOME BACK</span>

                                <h2>
                                    Hello, {user?.name?.split(" ")[0]}!
                                </h2>

                                <p>
                                    Manage your workspace, track tasks and
                                    collaborate with your team.
                                </p>
                            </div>

                            <div className="welcome-decoration">
                                <ClipboardList size={65} />
                            </div>
                        </div>

                        <div className="stats-grid">

                            <div className="stat-card">
                                <div className="stat-icon orange">
                                    <ClipboardList size={23} />
                                </div>

                                <div>
                                    <span>Total Tasks</span>
                                    <h2>{totalTasks}</h2>
                                </div>
                            </div>

                            <div className="stat-card">
                                <div className="stat-icon green">
                                    <CircleCheck size={23} />
                                </div>

                                <div>
                                    <span>Completed</span>
                                    <h2>{completedTasks}</h2>
                                </div>
                            </div>

                            <div className="stat-card">
                                <div className="stat-icon yellow">
                                    <Clock size={23} />
                                </div>

                                <div>
                                    <span>In Progress</span>
                                    <h2>{inProgressTasks}</h2>
                                </div>
                            </div>

                            <div className="stat-card">
                                <div className="stat-icon red">
                                    <CircleAlert size={23} />
                                </div>

                                <div>
                                    <span>To Do</span>
                                    <h2>{pendingTasks}</h2>
                                </div>
                            </div>

                        </div>

                        <div className="dashboard-section-heading">
                            <div>
                                <h2>Recent Tasks</h2>
                                <p>Your latest workspace activities</p>
                            </div>

                            <button
                                className="text-button"
                                onClick={() => changePage("tasks")}
                            >
                                View all tasks
                            </button>
                        </div>

                        <div className="task-grid">
                            {tasks.slice(0, 3).length > 0 ? (
                                tasks.slice(0, 3).map(renderTaskCard)
                            ) : (
                                <div className="empty-state">
                                    <ClipboardList size={35} />
                                    <h3>No tasks yet</h3>
                                    <p>Create your first task to get started.</p>

                                    <button
                                        className="primary-button"
                                        onClick={openCreateTask}
                                    >
                                        <Plus size={17} />
                                        Create Task
                                    </button>
                                </div>
                            )}
                        </div>

                    </section>
                )}

                {/* TASKS */}

                {activePage === "ai-assistant" && (
                    <section className="dashboard-content">
                        <div className="page-heading">
                            <div>
                                <h2>AI Assistant</h2>
                                <p>Get help with your tasks and planning.</p>
                            </div>
                        </div>
                        <AIChatbox tasks={tasks} user={user} />
                    </section>
                )}

                {activePage === "tasks" && (
                    <section className="dashboard-content">

                        <div className="page-heading">
                            <div>
                                <h2>Task Management</h2>
                                <p>
                                    Create, organize and track workspace tasks.
                                </p>
                            </div>

                            <button
                                className="primary-button"
                                onClick={openCreateTask}
                            >
                                <Plus size={18} />
                                Add Task
                            </button>
                        </div>

                        <div className="task-toolbar">

                            <div className="search-box">
                                <Search size={18} />

                                <input
                                    type="text"
                                    placeholder="Search tasks..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                />
                            </div>

                            <div className="filter-control">
                                <Filter size={17} />

                                <select
                                    value={statusFilter}
                                    onChange={(e) =>
                                        setStatusFilter(e.target.value)
                                    }
                                >
                                    <option value="All">All Status</option>
                                    <option value="To Do">To Do</option>
                                    <option value="In Progress">In Progress</option>
                                    <option value="Completed">Completed</option>
                                </select>
                            </div>

                            <div className="filter-control">
                                <select
                                    value={priorityFilter}
                                    onChange={(e) =>
                                        setPriorityFilter(e.target.value)
                                    }
                                >
                                    <option value="All">All Priorities</option>
                                    <option value="High">High</option>
                                    <option value="Medium">Medium</option>
                                    <option value="Low">Low</option>
                                </select>
                            </div>

                        </div>

                        <div className="task-grid">
                            {filteredTasks.length > 0 ? (
                                filteredTasks.map(renderTaskCard)
                            ) : (
                                <div className="empty-state">
                                    <Search size={35} />
                                    <h3>No tasks found</h3>
                                    <p>Try changing your search or filters.</p>
                                </div>
                            )}
                        </div>

                    </section>
                )}

                {/* MEMBERS */}

                {activePage === "members" && hasManagementAccess && (
                    <section className="dashboard-content">

                        <div className="page-heading">
                            <div>
                                <h2>Team Members</h2>
                                <p>Manage your workspace members.</p>
                            </div>

                            <button
                                className="primary-button"
                                onClick={() => setShowMemberModal(true)}
                            >
                                <UserPlus size={18} />
                                Add Member
                            </button>
                        </div>

                        <div className="table-container">
                            <table className="dashboard-table">
                                <thead>
                                    <tr>
                                        <th>Member</th>
                                        <th>Email</th>
                                        <th>Role</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {members.map((member) => (
                                        <tr key={member._id}>
                                            <td>
                                                <div className="table-user">
                                                    <div className="user-avatar">
                                                        {member.name?.charAt(0)?.toUpperCase()}
                                                    </div>

                                                    <strong>{member.name}</strong>
                                                </div>
                                            </td>

                                            <td>{member.email}</td>

                                            <td>
                                                <span className="role-badge">
                                                    {member.role}
                                                </span>
                                            </td>

                                            <td>
                                                <span className={`account-status ${member.isActive ? "active" : "inactive"}`}>
                                                    {member.isActive ? "Active" : "Inactive"}
                                                </span>
                                            </td>

                                            <td>
                                                {member.isActive && (
                                                    <button
                                                        className="icon-button delete-icon"
                                                        onClick={() =>
                                                            deactivateMember(member)
                                                        }
                                                        title="Deactivate member"
                                                    >
                                                        <Trash2 size={17} />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}

                                    {members.length === 0 && (
                                        <tr>
                                            <td colSpan="5" className="table-empty">
                                                No members found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                    </section>
                )}

                {/* ADMINISTRATION */}

                {activePage === "administration" && isAdmin && (
                    <section className="dashboard-content">

                        <div className="page-heading">
                            <div>
                                <h2>Administration</h2>
                                <p>
                                    Manage Admin and Manager accounts.
                                </p>
                            </div>

                            <button
                                className="primary-button"
                                onClick={() => setShowAdminModal(true)}
                            >
                                <Plus size={18} />
                                Create Account
                            </button>
                        </div>

                        <div className="table-container">
                            <table className="dashboard-table">
                                <thead>
                                    <tr>
                                        <th>Name</th>
                                        <th>Email</th>
                                        <th>Role</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {privilegedUsers.map((account) => (
                                        <tr key={account._id}>
                                            <td>
                                                <div className="table-user">
                                                    <div className="user-avatar">
                                                        {account.name?.charAt(0)?.toUpperCase()}
                                                    </div>

                                                    <strong>{account.name}</strong>
                                                </div>
                                            </td>

                                            <td>{account.email}</td>

                                            <td>
                                                <span className="role-badge">
                                                    {account.role}
                                                </span>
                                            </td>

                                            <td>
                                                <span className={`account-status ${account.isActive ? "active" : "inactive"}`}>
                                                    {account.isActive ? "Active" : "Inactive"}
                                                </span>
                                            </td>

                                            <td>
                                                {account.isActive &&
                                                    getId(account) !== currentUserId && (
                                                        <button
                                                            className="icon-button delete-icon"
                                                            onClick={() =>
                                                                deactivatePrivilegedUser(account)
                                                            }
                                                            title="Deactivate account"
                                                        >
                                                            <Trash2 size={17} />
                                                        </button>
                                                    )}
                                            </td>
                                        </tr>
                                    ))}

                                    {privilegedUsers.length === 0 && (
                                        <tr>
                                            <td colSpan="5" className="table-empty">
                                                No accounts found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                    </section>
                )}

                {/* ANALYTICS */}

                {activePage === "analytics" && hasManagementAccess && (
                    <section className="dashboard-content">

                        <div className="page-heading">
                            <div>
                                <h2>Workspace Analytics</h2>
                                <p>Monitor team task progress.</p>
                            </div>
                        </div>

                        <div className="analytics-grid">

                            <div className="analytics-card">
                                <span>Total Tasks</span>
                                <h2>{totalTasks}</h2>
                            </div>

                            <div className="analytics-card">
                                <span>Completed Tasks</span>
                                <h2>{completedTasks}</h2>
                            </div>

                            <div className="analytics-card">
                                <span>Team Members</span>
                                <h2>{members.length}</h2>
                            </div>

                        </div>

                        <div className="progress-panel">
                            <h3>Task Completion</h3>

                            <div className="progress-track">
                                <div
                                    className="progress-fill"
                                    style={{
                                        width: `${completionRate}%`
                                    }}
                                />
                            </div>

                            <strong>{completionRate}% completed</strong>
                        </div>

                        <div className="progress-panel">
                            <h3>Task Status Overview</h3>

                            <div className="analytics-row">
                                <span>To Do</span>
                                <strong>{pendingTasks}</strong>
                            </div>

                            <div className="analytics-row">
                                <span>In Progress</span>
                                <strong>{inProgressTasks}</strong>
                            </div>

                            <div className="analytics-row">
                                <span>Completed</span>
                                <strong>{completedTasks}</strong>
                            </div>
                        </div>

                    </section>
                )}

                {/* PROFILE */}

                {activePage === "activity" && hasManagementAccess && (
                    <section className="dashboard-content">

                        <div className="page-heading">
                            <div>
                                <h2>Team Activity</h2>
                                <p>
                                    See what your team is doing in real time.
                                </p>
                            </div>
                        </div>

                        <ActivityFeed
                            activities={activities}
                            onlineUsers={onlineUsers}
                            connected={connected}
                        />

                    </section>
                )}

                {activePage === "profile" && (
                    <section className="dashboard-content">

                        <div className="page-heading">
                            <div>
                                <h2>My Profile</h2>
                                <p>View and update your profile information.</p>
                            </div>
                        </div>

                        <div className="profile-panel">

                            <div className="profile-avatar">
                                {user?.name?.charAt(0)?.toUpperCase() || "U"}
                            </div>

                            <div className="profile-details">
                                <h3>{user?.name}</h3>
                                <p>{user?.email}</p>

                                <span className="role-badge">
                                    {role}
                                </span>
                            </div>

                            <form
                                className="profile-form"
                                onSubmit={updateProfile}
                            >
                                <label>
                                    Full Name

                                    <input
                                        type="text"
                                        value={profileForm.name}
                                        onChange={(e) =>
                                            setProfileForm({
                                                ...profileForm,
                                                name: e.target.value
                                            })
                                        }
                                        required
                                        minLength={2}
                                    />
                                </label>

                                <label>
                                    Email Address

                                    <input
                                        type="email"
                                        value={user?.email || ""}
                                        disabled
                                    />
                                </label>

                                <button
                                    type="submit"
                                    className="primary-button"
                                >
                                    Save Profile
                                </button>
                            </form>

                        </div>

                    </section>
                )}

            </main>

            {/* TASK MODAL */}

            {showTaskModal && (
                <div className="modal-overlay">
                    <div className="dashboard-modal">

                        <div className="modal-heading">
                            <div>
                                <h2>
                                    {editingTask ? "Edit Task" : "Create Task"}
                                </h2>

                                <p>
                                    Enter the task information below.
                                </p>
                            </div>

                            <button
                                className="icon-button"
                                onClick={() => setShowTaskModal(false)}
                            >
                                <X size={21} />
                            </button>
                        </div>

                        <form onSubmit={saveTask}>

                            <label className="form-label">
                                Task Title

                                <input
                                    type="text"
                                    value={taskForm.title}
                                    onChange={(e) =>
                                        setTaskForm({
                                            ...taskForm,
                                            title: e.target.value
                                        })
                                    }
                                    placeholder="Enter task title"
                                    required
                                    maxLength={200}
                                />
                            </label>

                            <label className="form-label">
                                Description

                                <textarea
                                    value={taskForm.description}
                                    onChange={(e) =>
                                        setTaskForm({
                                            ...taskForm,
                                            description: e.target.value
                                        })
                                    }
                                    placeholder="Describe your task"
                                    rows="4"
                                />
                            </label>

                            <div className="form-row">

                                <label className="form-label">
                                    Priority

                                    <select
                                        value={taskForm.priority}
                                        onChange={(e) =>
                                            setTaskForm({
                                                ...taskForm,
                                                priority: e.target.value
                                            })
                                        }
                                    >
                                        <option value="Low">Low</option>
                                        <option value="Medium">Medium</option>
                                        <option value="High">High</option>
                                    </select>
                                </label>

                                <label className="form-label">
                                    Status

                                    <select
                                        value={taskForm.status}
                                        onChange={(e) =>
                                            setTaskForm({
                                                ...taskForm,
                                                status: e.target.value
                                            })
                                        }
                                    >
                                        <option value="To Do">To Do</option>
                                        <option value="In Progress">In Progress</option>
                                        <option value="Completed">Completed</option>
                                    </select>
                                </label>

                            </div>

                            <label className="form-label">
                                Due Date

                                <input
                                    type="date"
                                    value={taskForm.dueDate}
                                    onChange={(e) =>
                                        setTaskForm({
                                            ...taskForm,
                                            dueDate: e.target.value
                                        })
                                    }
                                />
                            </label>

                            {hasManagementAccess && (
                                <label className="form-label">
                                    Assign To

                                    <select
                                        value={taskForm.assignedTo}
                                        onChange={(e) =>
                                            setTaskForm({
                                                ...taskForm,
                                                assignedTo: e.target.value
                                            })
                                        }
                                    >
                                        <option value="">Unassigned</option>

                                        {members
                                            .filter((member) => member.isActive)
                                            .map((member) => (
                                                <option
                                                    key={member._id}
                                                    value={member._id}
                                                >
                                                    {member.name}
                                                </option>
                                            ))}
                                    </select>
                                </label>
                            )}

                            {!editingTask && (
                                <div className="form-label task-file-upload">
                                    <span>Attachments</span>
                                    <p>
                                        Add files or choose a folder. Maximum 20 files,
                                        10 MB each.
                                    </p>
                                    <div className="task-file-pickers">
                                        <label className="secondary-button">
                                            <Paperclip size={16} />
                                            Choose files
                                            <input
                                                type="file"
                                                multiple
                                                accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,.json,.xml"
                                                onChange={(event) => {
                                                    addTaskFiles(event.target.files);
                                                    event.target.value = "";
                                                }}
                                            />
                                        </label>
                                        <label className="secondary-button">
                                            <FolderUp size={16} />
                                            Choose folder
                                            <input
                                                type="file"
                                                multiple
                                                webkitdirectory=""
                                                directory=""
                                                onChange={(event) => {
                                                    addTaskFiles(event.target.files);
                                                    event.target.value = "";
                                                }}
                                            />
                                        </label>
                                    </div>
                                    {selectedTaskFiles.length > 0 && (
                                        <ul className="task-file-list">
                                            {selectedTaskFiles.map((file, index) => (
                                                <li key={`${file.name}-${file.lastModified}-${index}`}>
                                                    <span>
                                                        {file.webkitRelativePath || file.name}
                                                        {" "}({(file.size / (1024 * 1024)).toFixed(2)} MB)
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="icon-button"
                                                        aria-label={`Remove ${file.name}`}
                                                        onClick={() =>
                                                            setSelectedTaskFiles((currentFiles) =>
                                                                currentFiles.filter(
                                                                    (_, fileIndex) => fileIndex !== index
                                                                )
                                                            )
                                                        }
                                                    >
                                                        <X size={15} />
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}

                            <div className="modal-actions">
                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={() => setShowTaskModal(false)}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={saving}
                                >
                                    {saving
                                        ? "Saving..."
                                        : editingTask
                                            ? "Update Task"
                                            : "Create Task"}
                                </button>
                            </div>

                        </form>

                    </div>
                </div>
            )}

            {/* MEMBER MODAL */}

            {showMemberModal && (
                <div className="modal-overlay">
                    <div className="dashboard-modal">

                        <div className="modal-heading">
                            <div>
                                <h2>Add Team Member</h2>
                                <p>Create a new Member account.</p>
                            </div>

                            <button
                                className="icon-button"
                                onClick={() => setShowMemberModal(false)}
                            >
                                <X size={21} />
                            </button>
                        </div>

                        <form onSubmit={createMember}>

                            <label className="form-label">
                                Full Name

                                <input
                                    type="text"
                                    value={memberForm.name}
                                    onChange={(e) =>
                                        setMemberForm({
                                            ...memberForm,
                                            name: e.target.value
                                        })
                                    }
                                    required
                                />
                            </label>

                            <label className="form-label">
                                Email

                                <input
                                    type="email"
                                    value={memberForm.email}
                                    onChange={(e) =>
                                        setMemberForm({
                                            ...memberForm,
                                            email: e.target.value
                                        })
                                    }
                                    required
                                />
                            </label>

                            <label className="form-label">
                                Password

                                <input
                                    type="password"
                                    value={memberForm.password}
                                    onChange={(e) =>
                                        setMemberForm({
                                            ...memberForm,
                                            password: e.target.value
                                        })
                                    }
                                    minLength={8}
                                    required
                                />
                            </label>

                            <div className="modal-actions">
                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={() => setShowMemberModal(false)}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={saving}
                                >
                                    {saving ? "Creating..." : "Create Member"}
                                </button>
                            </div>

                        </form>

                    </div>
                </div>
            )}

            {/* ADMIN MODAL */}

            {showAdminModal && isAdmin && (
                <div className="modal-overlay">
                    <div className="dashboard-modal">

                        <div className="modal-heading">
                            <div>
                                <h2>Create Account</h2>
                                <p>Create an Admin or Manager account.</p>
                            </div>

                            <button
                                className="icon-button"
                                onClick={() => setShowAdminModal(false)}
                            >
                                <X size={21} />
                            </button>
                        </div>

                        <form onSubmit={createPrivilegedUser}>

                            <label className="form-label">
                                Full Name

                                <input
                                    type="text"
                                    value={adminForm.name}
                                    onChange={(e) =>
                                        setAdminForm({
                                            ...adminForm,
                                            name: e.target.value
                                        })
                                    }
                                    required
                                />
                            </label>

                            <label className="form-label">
                                Email

                                <input
                                    type="email"
                                    value={adminForm.email}
                                    onChange={(e) =>
                                        setAdminForm({
                                            ...adminForm,
                                            email: e.target.value
                                        })
                                    }
                                    required
                                />
                            </label>

                            <label className="form-label">
                                Password

                                <input
                                    type="password"
                                    value={adminForm.password}
                                    onChange={(e) =>
                                        setAdminForm({
                                            ...adminForm,
                                            password: e.target.value
                                        })
                                    }
                                    minLength={8}
                                    required
                                />
                            </label>

                            <label className="form-label">
                                Account Role

                                <select
                                    value={adminForm.role}
                                    onChange={(e) =>
                                        setAdminForm({
                                            ...adminForm,
                                            role: e.target.value
                                        })
                                    }
                                >
                                    <option value="manager">Manager</option>
                                    <option value="admin">Admin</option>
                                </select>
                            </label>

                            <div className="modal-actions">
                                <button
                                    type="button"
                                    className="secondary-button"
                                    onClick={() => setShowAdminModal(false)}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="primary-button"
                                    disabled={saving}
                                >
                                    {saving ? "Creating..." : "Create Account"}
                                </button>
                            </div>

                        </form>

                    </div>
                </div>
            )}

            {/* LIVE NOTIFICATION TOAST */}

            {liveToast && (
                <div className="live-toast" role="status">
                    <strong>{liveToast.title}</strong>
                    <span>{liveToast.message}</span>
                </div>
            )}

        </div>
    );
}