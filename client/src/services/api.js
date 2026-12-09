import axios from "axios";

// =====================================
// API BASE URL
// =====================================

const ENV_API_URL = import.meta.env.VITE_API_URL;

const API_BASE_URL = ENV_API_URL
    ? ENV_API_URL.replace(/\/+$/, "").endsWith("/api")
        ? ENV_API_URL.replace(/\/+$/, "")
        : `${ENV_API_URL.replace(/\/+$/, "")}/api`
    : "http://localhost:5000/api";

const API = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true
});

// =====================================
// ACCESS TOKEN MEMORY STORAGE
// =====================================

let accessToken = null;

export const setAccessToken = (token) => {
    accessToken = token;
};

export const clearAccessToken = () => {
    accessToken = null;
};

export const getAccessToken = () => {
    return accessToken;
};

// =====================================
// REQUEST INTERCEPTOR
// =====================================

API.interceptors.request.use(
    (config) => {
        if (accessToken) {
            config.headers.Authorization = `Bearer ${accessToken}`;
        }

        if (
            typeof FormData !== "undefined" &&
            config.data instanceof FormData
        ) {
            delete config.headers["Content-Type"];
            delete config.headers["content-type"];
        }

        return config;
    },
    (error) => Promise.reject(error)
);

// =====================================
// AUTOMATIC TOKEN REFRESH
// =====================================

let refreshPromise = null;

API.interceptors.response.use(
    (response) => response,

    async (error) => {
        const originalRequest = error.config;

        if (
            error.response?.status === 401 &&
            originalRequest &&
            !originalRequest._retry &&
            !originalRequest.url?.includes("/auth/login") &&
            !originalRequest.url?.includes("/auth/register") &&
            !originalRequest.url?.includes("/auth/refresh")
        ) {
            originalRequest._retry = true;

            try {
                if (!refreshPromise) {
                    refreshPromise = axios.post(
                        `${API.defaults.baseURL}/auth/refresh`,
                        {},
                        {
                            withCredentials: true
                        }
                    )
                    .then((response) => {
                        const newToken = response.data.accessToken;

                        if (!newToken) {
                            throw new Error("Access token missing");
                        }

                        setAccessToken(newToken);

                        return newToken;
                    })
                    .finally(() => {
                        refreshPromise = null;
                    });
                }

                const newToken = await refreshPromise;

                originalRequest.headers =
                    originalRequest.headers || {};

                originalRequest.headers.Authorization =
                    `Bearer ${newToken}`;

                return API(originalRequest);

            } catch (refreshError) {
                clearAccessToken();

                localStorage.removeItem("pulseworksUser");
                localStorage.removeItem("pulseworksAccessToken");
                localStorage.removeItem("pulseworksToken");

                window.dispatchEvent(new Event("auth:expired"));

                return Promise.reject(refreshError);
            }
        }

        return Promise.reject(error);
    }
);

export default API;