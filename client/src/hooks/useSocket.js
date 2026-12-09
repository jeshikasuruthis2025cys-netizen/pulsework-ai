import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import api, { getAccessToken } from "../services/api";

// Socket.IO talks to the same server/port as the REST API.
const SOCKET_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const MAX_AUTH_RETRIES = 3;

export default function useSocket(enabled) {

    const [socket, setSocket] = useState(null);
    const [connected, setConnected] = useState(false);

    useEffect(() => {

        if (!enabled) return undefined;

        let authRetries = 0;
        let stopped = false;

        const instance = io(SOCKET_URL, {
            // Function form => the CURRENT access token is read on every (re)connect
            auth: (callback) => callback({ token: getAccessToken() }),
            reconnectionDelayMax: 10000
        });

        // If the access token expired, the axios interceptor refreshes it
        // automatically (and logs the user out if the refresh also fails).
        const refreshViaApi = () =>
            api.get("/notifications", { params: { limit: 1 } });

        instance.on("connect", () => {
            authRetries = 0;
            setConnected(true);
        });

        instance.on("connect_error", async (error) => {

            setConnected(false);

            const code = error?.data?.code;

            if (
                (code === "TOKEN_EXPIRED" || code === "AUTH_FAILED") &&
                authRetries < MAX_AUTH_RETRIES
            ) {
                authRetries += 1;

                try {
                    await refreshViaApi();
                } catch {
                    return;
                }

                if (!stopped && !instance.active) {
                    instance.connect();
                }
            }
        });

        instance.on("disconnect", async (reason) => {

            setConnected(false);

            if (reason === "io server disconnect" && !stopped) {
                try {
                    await refreshViaApi();
                    if (!stopped) instance.connect();
                } catch {
                    // 401 -> interceptor logs the user out
                }
            }
        });

        instance.on("auth:revoked", () => {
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