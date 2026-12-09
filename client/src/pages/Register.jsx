import React, { useState } from "react";

import {
    Link,
    useNavigate
} from "react-router-dom";

import {
    User,
    Mail,
    LockKeyhole,
    Eye,
    EyeOff,
    ArrowRight,
    LoaderCircle
} from "lucide-react";

import API from "../services/api";
import { useAuth } from "../App";

import "./Login.css";

function Register() {

    const navigate = useNavigate();

    const { login } = useAuth();

    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [role, setRole] = useState("member");

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] =
        useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    // =====================================
    // REGISTER SUBMISSION
    // =====================================

    const handleSubmit = async (e) => {

        e.preventDefault();

        setError("");

        if (!name.trim() || !email.trim() || !password) {
            setError("Please complete all required fields.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        if (password.length < 8) {
            setError("Password must contain at least 8 characters.");
            return;
        }

        try {

            setLoading(true);

            const response = await API.post(
                "/auth/register",
                {
                    name: name.trim(),
                    email: email.trim().toLowerCase(),
                    password,
                    role
                }
            );

            const data = response.data;

            if (!data.success) {
                throw new Error(
                    data.message || "Registration failed."
                );
            }

            // Registration does not necessarily create a login session.
            // Use the returned token only if the backend provides one.
            if (data.accessToken && data.user) {

                login(
                    data.user,
                    data.accessToken
                );

                navigate("/dashboard", {
                    replace: true
                });

            } else {

                navigate("/login", {
                    replace: true,
                    state: {
                        message: "Registration successful. Please sign in."
                    }
                });
            }

        } catch (err) {

            console.error(
                "REGISTRATION ERROR:",
                err.response?.data || err.message
            );

            setError(
                err.response?.data?.message ||
                err.message ||
                "Registration failed. Please try again."
            );

        } finally {

            setLoading(false);
        }
    };

    return (

        <div className="login-page">

            <div className="login-card">

                {/* HEADER */}

                <div className="login-header">

                    <div className="login-logo">
                        <User size={26} />
                    </div>

                    <h1>Create Account</h1>

                    <p>
                        Join PulseWorks AI and manage your workspace.
                    </p>

                </div>

                {/* FORM */}

                <form onSubmit={handleSubmit}>

                    {/* NAME */}

                    <div className="form-group">

                        <label htmlFor="name">
                            Full Name
                        </label>

                        <div className="input-wrapper">

                            <User size={19} />

                            <input
                                id="name"
                                type="text"
                                placeholder="Enter your full name"
                                value={name}
                                onChange={(e) =>
                                    setName(e.target.value)
                                }
                                autoComplete="name"
                                minLength={2}
                                maxLength={100}
                                required
                            />

                        </div>

                    </div>

                    {/* EMAIL */}

                    <div className="form-group">

                        <label htmlFor="email">
                            Email Address
                        </label>

                        <div className="input-wrapper">

                            <Mail size={19} />

                            <input
                                id="email"
                                type="email"
                                placeholder="Enter your email"
                                value={email}
                                onChange={(e) =>
                                    setEmail(e.target.value)
                                }
                                autoComplete="email"
                                required
                            />

                        </div>

                    </div>

                    <div className="form-group">
                        <label htmlFor="accountRole">Choose Role</label>
                        <div className="input-wrapper">
                            <User size={19} aria-hidden="true" />
                            <select
                                id="accountRole"
                                value={role}
                                onChange={(event) =>
                                    setRole(event.target.value)
                                }
                            >
                                <option value="member">Member</option>
                                <option value="manager">Manager</option>
                            </select>
                        </div>
                    </div>

                    {/* PASSWORD */}

                    <div className="form-group">

                        <label htmlFor="password">
                            Password
                        </label>

                        <div className="input-wrapper">

                            <LockKeyhole size={19} />

                            <input
                                id="password"
                                type={
                                    showPassword
                                        ? "text"
                                        : "password"
                                }
                                placeholder="Create a strong password"
                                value={password}
                                onChange={(e) =>
                                    setPassword(e.target.value)
                                }
                                autoComplete="new-password"
                                maxLength={128}
                                required
                            />

                            <button
                                type="button"
                                className="password-toggle"
                                onClick={() =>
                                    setShowPassword(!showPassword)
                                }
                                aria-label="Toggle password visibility"
                            >
                                {showPassword
                                    ? <EyeOff size={19} />
                                    : <Eye size={19} />}
                            </button>

                        </div>

                    </div>

                    {/* CONFIRM PASSWORD */}

                    <div className="form-group">

                        <label htmlFor="confirmPassword">
                            Confirm Password
                        </label>

                        <div className="input-wrapper">

                            <LockKeyhole size={19} />

                            <input
                                id="confirmPassword"
                                type={
                                    showConfirmPassword
                                        ? "text"
                                        : "password"
                                }
                                placeholder="Confirm your password"
                                value={confirmPassword}
                                onChange={(e) =>
                                    setConfirmPassword(e.target.value)
                                }
                                autoComplete="new-password"
                                maxLength={128}
                                required
                            />

                            <button
                                type="button"
                                className="password-toggle"
                                onClick={() =>
                                    setShowConfirmPassword(
                                        !showConfirmPassword
                                    )
                                }
                                aria-label="Toggle confirm password visibility"
                            >
                                {showConfirmPassword
                                    ? <EyeOff size={19} />
                                    : <Eye size={19} />}
                            </button>

                        </div>

                    </div>

                    {/* PASSWORD REQUIREMENTS */}

                    <div className="password-requirements">

                        <p>Password requirements:</p>

                        <ul>
                            <li>At least 8 characters</li>
                            <li>One uppercase letter</li>
                            <li>One lowercase letter</li>
                            <li>One number</li>
                            <li>One special character</li>
                        </ul>

                    </div>

                    {/* ERROR */}

                    {error && (

                        <div
                            className="login-error"
                            role="alert"
                        >
                            {error}
                        </div>

                    )}

                    {/* SUBMIT */}

                    <button
                        type="submit"
                        className="login-button"
                        disabled={loading}
                    >

                        {loading ? (

                            <>
                                <LoaderCircle
                                    size={19}
                                    className="login-spinner"
                                />

                                Creating Account...
                            </>

                        ) : (

                            <>
                                Create Account

                                <ArrowRight size={19} />
                            </>

                        )}

                    </button>

                </form>

                {/* FOOTER */}

                <div className="login-footer">

                    <p>
                        Already have an account?{" "}

                        <Link to="/login">
                            Sign In
                        </Link>
                    </p>

                    <Link
                        to="/"
                        className="back-home"
                    >
                        ← Back to Home
                    </Link>

                </div>

            </div>

        </div>
    );
}

export default Register;