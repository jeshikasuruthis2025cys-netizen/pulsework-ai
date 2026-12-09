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
import Dashboard from "./pages/Dashboard";

import api from "./services/api";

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
            const savedUser = localStorage.getItem("pulseworksUser");

            return savedUser ? JSON.parse(savedUser) : null;
        } catch {
            return null;
        }
    });

    const [loading, setLoading] = useState(false);

    // =================================
    // LOGIN
    // =================================

    const login = (userData) => {
        setUser(userData);

        localStorage.setItem(
            "pulseworksUser",
            JSON.stringify(userData)
        );
    };

    // =================================
    // LOGOUT
    // =================================

    const logout = async () => {
        try {
            await api.post("/auth/logout");
        } catch (error) {
            console.error("Logout error:", error);
        } finally {
            setUser(null);

            localStorage.removeItem("pulseworksUser");
            localStorage.removeItem("pulseworksToken");
            localStorage.removeItem("pulseworksAccessToken");
        }
    };

    // =================================
    // SYNC USER DATA
    // =================================

    useEffect(() => {
        if (!user) {
            localStorage.removeItem("pulseworksUser");
        }
    }, [user]);

    const value = {
        user,
        setUser,
        login,
        logout,
        loading,
        setLoading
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
    const { user } = useAuth();

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    return children;
}

// =====================================
// PUBLIC ROUTE
// =====================================

function PublicRoute({ children }) {
    const { user } = useAuth();

    if (user) {
        return <Navigate to="/dashboard" replace />;
    }

    return children;
}

// =====================================
// APP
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

                    {/* DASHBOARD */}

                    <Route
                        path="/dashboard"
                        element={
                            <ProtectedRoute>
                                <Dashboard />
                            </ProtectedRoute>
                        }
                    />

                    {/* FALLBACK */}

                    <Route
                        path="*"
                        element={<Navigate to="/" replace />}
                    />

                </Routes>
            </AuthProvider>
        </BrowserRouter>
    );
}