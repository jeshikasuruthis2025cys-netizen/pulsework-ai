import { Server } from "socket.io";
import User from "../models/User.js";
import Session from "../models/Session.js";
import { verifyAccessToken } from "../middleware/verifyAccessToken.js";

let io;
const onlineUsers = new Map();

const isPrivilegedRole = (role) => role === "admin" || role === "manager";

const getPresenceSnapshot = () =>
    [...onlineUsers.values()].map(({ id, name, role }) => ({
        id,
        name,
        role
    }));

export const initializeSocketServer = (httpServer, allowedOrigins) => {
    io = new Server(httpServer, {
        cors: {
            origin: allowedOrigins,
            credentials: true
        }
    });

    io.use(async (socket, next) => {
        try {
            socket.data.user = await verifyAccessToken(
                socket.handshake.auth?.token
            );
            return next();
        } catch (error) {
            const authError = new Error(error.message);
            authError.data = { code: error.code || "AUTH_FAILED" };
            return next(authError);
        }
    });

    io.on("connection", (socket) => {
        const { id, role, sessionId } = socket.data.user;
        const { name } = socket.data.user;
        socket.join(`user:${id}`);
        socket.join(`session:${sessionId}`);

        if (isPrivilegedRole(role)) {
            socket.join("managers");
            socket.emit("presence:list", getPresenceSnapshot());
        }

        const presence = onlineUsers.get(id) || {
            id,
            name,
            role,
            count: 0
        };
        presence.count += 1;
        onlineUsers.set(id, presence);

        if (presence.count === 1) {
            io.to("managers").emit("presence:update", {
                id,
                name,
                role,
                online: true
            });
        }

        const sessionCheck = setInterval(async () => {
            try {
                const session = await Session.exists({
                    _id: sessionId,
                    user: id,
                    revokedAt: null,
                    expiresAt: { $gt: new Date() }
                });
                const activeUser = await User.exists({
                    _id: id,
                    isActive: true
                });

                if (!session || !activeUser) socket.disconnect(true);
            } catch (error) {
                console.error("SOCKET SESSION CHECK ERROR:", error);
                socket.disconnect(true);
            }
        }, 60_000);

        socket.on("disconnect", () => {
            clearInterval(sessionCheck);
            const currentPresence = onlineUsers.get(id);
            if (!currentPresence) return;

            currentPresence.count -= 1;
            if (currentPresence.count <= 0) {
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

    return io;
};

export const disconnectUserSockets = (userId) => {
    if (io) io.in(`user:${userId}`).disconnectSockets(true);
};

export const disconnectSessionSockets = (sessionId) => {
    if (io) io.in(`session:${sessionId}`).disconnectSockets(true);
};

export const emitToUser = (userId, event, payload) => {
    if (io && userId) io.to(`user:${userId}`).emit(event, payload);
};

export const emitToManagers = (event, payload) => {
    if (io) io.to("managers").emit(event, payload);
};

export const emitToAudience = (
    { userIds = [], managers = false },
    event,
    payload
) => {
    if (!io) return;

    const rooms = [...new Set(userIds.filter(Boolean))].map(
        (userId) => `user:${userId}`
    );
    if (managers) rooms.push("managers");
    if (rooms.length > 0) io.to(rooms).emit(event, payload);
};

export const getIO = () => io;
