import { Server } from "socket.io";
import Session from "../models/Session.js";
import User from "../models/User.js";
import { verifyAccessToken } from "../utils/verifyAccessToken.js";

// =====================================
// SOCKET.IO SERVER
// =====================================
//
// Rooms:
//   user:<id>      -> every tab/device of one user
//   managers       -> every admin + manager (never members)
//   session:<sid>  -> one login session (used to force-logout)
//
// Authorization is decided HERE on the server, from the database role.
// A member can never join the "managers" room, even if they edit the
// client code.

let io = null;

// userId -> { id, name, role, count }
const onlineUsers = new Map();

const isManagerRole = (role) => role === "admin" || role === "manager";

const presenceSnapshot = () =>
    [...onlineUsers.values()].map(({ id, name, role }) => ({
        id,
        name,
        role
    }));

// =====================================
// INIT
// =====================================

export const initSocket = (httpServer, allowedOrigins = []) => {
    io = new Server(httpServer, {
        cors: {
            origin: allowedOrigins,
            credentials: true,
            methods: ["GET", "POST"]
        },
        pingInterval: 25000,
        pingTimeout: 20000
    });

    // ---- Authentication (runs before every connection) ----
    io.use(async (socket, next) => {
        try {
            socket.user = await verifyAccessToken(
                socket.handshake.auth?.token
            );
            next();
        } catch (error) {
            const authError = new Error(error.message);
            authError.data = { code: error.code || "AUTH_FAILED" };
            next(authError);
        }
    });

    // ---- Connection ----
    io.on("connection", (socket) => {
        const { id, name, role, sessionId } = socket.user;

        socket.join(`user:${id}`);
        socket.join(`session:${sessionId}`);

        if (isManagerRole(role)) {
            socket.join("managers");
            socket.emit("presence:list", presenceSnapshot());
        }

        // ---- Presence (who is online) ----
        const entry = onlineUsers.get(id) || { id, name, role, count: 0 };
        entry.count += 1;
        onlineUsers.set(id, entry);

        if (entry.count === 1) {
            io.to("managers").emit("presence:update", {
                id,
                name,
                role,
                online: true
            });
        }

        socket.on("disconnect", () => {
            const current = onlineUsers.get(id);
            if (!current) return;

            current.count -= 1;

            if (current.count <= 0) {
                onlineUsers.delete(id);
                io.to("managers").emit("presence:update", {
                    id,
                    name,
                    role,
                    online: false
                });
            }
        });
    });

    // ---- Safety net: drop sockets whose session was revoked ----
    // (covers admin deactivation, password reset, etc.)
    const sweep = setInterval(async () => {
        try {
            const sockets = await io.fetchSockets();

            for (const socket of sockets) {
                const { id, sessionId } = socket.user || {};
                if (!id) continue;

                const [user, session] = await Promise.all([
                    User.exists({ _id: id, isActive: true }),
                    Session.exists({
                        _id: sessionId,
                        revokedAt: null,
                        expiresAt: { $gt: new Date() }
                    })
                ]);

                if (!user || !session) {
                    socket.emit("auth:revoked");
                    socket.disconnect(true);
                }
            }
        } catch (error) {
            console.error("SOCKET SWEEP ERROR:", error.message);
        }
    }, 2 * 60 * 1000);

    sweep.unref();

    return io;
};

export const getIO = () => io;

// =====================================
// EMIT HELPERS (safe no-ops if socket is not started)
// =====================================

export const emitToUser = (userId, event, payload) => {
    if (!io || !userId) return;
    io.to(`user:${userId}`).emit(event, payload);
};

export const emitToManagers = (event, payload) => {
    if (!io) return;
    io.to("managers").emit(event, payload);
};

// Send to several specific users, optionally plus all managers.
// A socket in more than one of these rooms still receives it once.
export const emitToAudience = (
    { userIds = [], managers = false },
    event,
    payload
) => {
    if (!io) return;

    const rooms = [...new Set(userIds.filter(Boolean))].map(
        (id) => `user:${id}`
    );

    if (managers) rooms.push("managers");
    if (rooms.length === 0) return;

    io.to(rooms).emit(event, payload);
};

// =====================================
// FORCE DISCONNECT
// =====================================

export const disconnectUser = (userId) => {
    if (!io || !userId) return;
    io.in(`user:${userId}`).disconnectSockets(true);
};

export const disconnectSession = (sessionId) => {
    if (!io || !sessionId) return;
    io.in(`session:${sessionId}`).disconnectSockets(true);
};