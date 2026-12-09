import React, {
    createContext,
    useContext,
    useEffect,
    useState
} from "react";

import {
    BrowserRouter,
    Routes,
    Route,
    Navigate
} from "react-router-dom";

import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";

import API, {
    setAccessToken,
    clearAccessToken
} from "./services/api";

// =====================================
// AUTH CONTEXT
// =====================================

const AuthContext = createContext(null);

export const useAuth = () => {
    return useContext(AuthContext);
};

// =====================================
// AUTH PROVIDER
// =====================================

function AuthProvider({ children }) {

    const [user, setUser] = useState(() => {

        try {
            const savedUser =
                localStorage.getItem("pulseworksUser");

            return savedUser
                ? JSON.parse(savedUser)
                : null;

        } catch {
            localStorage.removeItem("pulseworksUser");
            return null;
        }
    });

    const [loadingAuth, setLoadingAuth] = useState(true);

    // =====================================
    // LOGIN
    // =====================================

    const login = (userData, token) => {

        if (!userData || !token) {
            throw new Error("Invalid authentication data.");
        }

        setUser(userData);

        // Store access token in API memory
        setAccessToken(token);

        localStorage.setItem(
            "pulseworksUser",
            JSON.stringify(userData)
        );
    };

    // =====================================
    // LOGOUT
    // =====================================

    const logout = async () => {

        try {
            await API.post("/auth/logout");
        } catch (error) {
            console.error(
                "Logout request:",
                error.response?.data || error.message
            );
        } finally {

            setUser(null);

            clearAccessToken();

            localStorage.removeItem("pulseworksUser");
            localStorage.removeItem("pulseworksAccessToken");
            localStorage.removeItem("pulseworksToken");
        }
    };

    // =====================================
    // REFRESH AUTHENTICATION
    // =====================================

    useEffect(() => {

        let mounted = true;

        const restoreSession = async () => {

            try {

                const response = await API.post(
                    "/auth/refresh",
                    {}
                );

                const token = response.data?.accessToken;

                if (!token) {
                    throw new Error("Access token missing.");
                }

                // Restore token into API memory
                setAccessToken(token);

                // Refresh endpoint may return user details
                if (response.data?.user) {

                    if (mounted) {
                        setUser(response.data.user);

                        localStorage.setItem(
                            "pulseworksUser",
                            JSON.stringify(response.data.user)
                        );
                    }

                } else if (mounted) {

                    // Existing user is retained from localStorage.
                    const savedUser =
                        localStorage.getItem("pulseworksUser");

                    if (savedUser) {
                        setUser(JSON.parse(savedUser));
                    } else {
                        setUser(null);
                    }
                }

            } catch (error) {

                clearAccessToken();

                localStorage.removeItem("pulseworksUser");
                localStorage.removeItem("pulseworksAccessToken");
                localStorage.removeItem("pulseworksToken");

                if (mounted) {
                    setUser(null);
                }

            } finally {

                if (mounted) {
                    setLoadingAuth(false);
                }
            }
        };

        restoreSession();

        return () => {
            mounted = false;
        };

    }, []);

    // =====================================
    // HANDLE EXPIRED SESSION
    // =====================================

    useEffect(() => {

        const handleExpired = () => {

            setUser(null);

            clearAccessToken();

            localStorage.removeItem("pulseworksUser");
            localStorage.removeItem("pulseworksAccessToken");
            localStorage.removeItem("pulseworksToken");
        };

        window.addEventListener(
            "auth:expired",
            handleExpired
        );

        return () => {

            window.removeEventListener(
                "auth:expired",
                handleExpired
            );
        };

    }, []);

    // =====================================
    // AUTH CONTEXT VALUE
    // =====================================

    const value = {
        user,
        setUser,
        login,
        logout,
        loadingAuth
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

// =====================================
// PROTECTED ROUTE
// =====================================

function ProtectedRoute({ children }) {

    const { user, loadingAuth } = useAuth();

    if (loadingAuth) {
        return (
            <div className="app-loading">
                Loading your workspace...
            </div>
        );
    }

    if (!user) {
        return (
            <Navigate
                to="/login"
                replace
            />
        );
    }

    return children;
}

// =====================================
// PUBLIC ROUTE
// =====================================

function PublicRoute({ children }) {

    const { user, loadingAuth } = useAuth();

    if (loadingAuth) {
        return (
            <div className="app-loading">
                Loading...
            </div>
        );
    }

    if (user) {
        return (
            <Navigate
                to="/dashboard"
                replace
            />
        );
    }

    return children;
}

// =====================================
// APP COMPONENT
// =====================================

export default function App() {

    return (

        <BrowserRouter>

            <AuthProvider>

                <Routes>

                    {/* LANDING PAGE */}

                    <Route
                        path="/"
                        element={
                            <PublicRoute>
                                <Landing />
                            </PublicRoute>
                        }
                    />

                    {/* LOGIN */}

                    <Route
                        path="/login"
                        element={
                            <PublicRoute>
                                <Login />
                            </PublicRoute>
                        }
                    />

                    {/* REGISTER */}

                    <Route
                        path="/register"
                        element={
                            <PublicRoute>
                                <Register />
                            </PublicRoute>
                        }
                    />

                    <Route
                        path="/forgot-password"
                        element={<ForgotPassword />}
                    />

                    <Route
                        path="/reset-password"
                        element={<ResetPassword />}
                    />

                    {/* DASHBOARD */}

                    <Route
                        path="/dashboard"
                        element={
                            <ProtectedRoute>
                                <Dashboard />
                            </ProtectedRoute>
                        }
                    />

                    {/* UNKNOWN ROUTES */}

                    <Route
                        path="*"
                        element={
                            <Navigate
                                to="/"
                                replace
                            />
                        }
                    />

                </Routes>

            </AuthProvider>

        </BrowserRouter>
    );
}