import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import api, {
    getAccessToken,
    setAccessToken,
    clearAccessToken
} from "../services/api";

// VITE_API_URL is normally the REST API URL (for example, https://host/api).
// Socket.IO must connect to the server origin, not the /api namespace.
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const SOCKET_URL = API_URL.replace(/\/+$/, "").replace(/\/api$/i, "");

export default function useSocket(enabled) {
    const [socket, setSocket] = useState(null);
    const [connected, setConnected] = useState(false);

    useEffect(() => {
        if (!enabled) {
            setSocket(null);
            setConnected(false);
            return undefined;
        }

        let stopped = false;
        let refreshing = false;
        let authRetries = 0;
        const maxAuthRetries = 2;

        const instance = io(SOCKET_URL, {
            auth: (callback) => callback({ token: getAccessToken() }),
            withCredentials: true,
            reconnection: true,
            reconnectionAttempts: Infinity,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 10000,
            timeout: 20000
        });

        const refreshAndReconnect = async () => {
            if (refreshing || stopped || authRetries >= maxAuthRetries) return;
            refreshing = true;
            authRetries += 1;

            try {
                // Call refresh directly: the API response interceptor intentionally
                // excludes /auth/refresh to prevent refresh loops.
                const response = await api.post("/auth/refresh", {});
                const token = response.data?.accessToken;

                if (!token) {
                    throw new Error("Refresh response did not contain an access token.");
                }

                setAccessToken(token);

                if (!stopped) {
                    // Reconnect so the auth callback sends the newly issued token.
                    instance.disconnect();
                    instance.connect();
                }
            } catch (error) {
                clearAccessToken();
                window.dispatchEvent(new Event("auth:expired"));
            } finally {
                refreshing = false;
            }
        };

        instance.on("connect", () => {
            authRetries = 0;
            setConnected(true);
        });

        instance.on("connect_error", (error) => {
            setConnected(false);

            const code = error?.data?.code;
            if (code === "TOKEN_EXPIRED" || code === "AUTH_FAILED") {
                void refreshAndReconnect();
            }
        });

        instance.on("disconnect", (reason) => {
            setConnected(false);

            // A server-initiated disconnect requires an explicit reconnect.
            // Normal transport interruptions are handled by Socket.IO itself.
            if (reason === "io server disconnect" && !stopped) {
                instance.connect();
            }
        });

        instance.on("auth:revoked", () => {
            clearAccessToken();
            window.dispatchEvent(new Event("auth:expired"));
        });

        setSocket(instance);

        return () => {
            stopped = true;
            instance.removeAllListeners();
            instance.disconnect();
            setSocket(null);
            setConnected(false);
        };
    }, [enabled]);

    return { socket, connected };
}
