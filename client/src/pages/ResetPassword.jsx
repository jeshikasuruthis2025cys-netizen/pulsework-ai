import React, { useState } from "react";

import {
    Link,
    useNavigate,
    useSearchParams
} from "react-router-dom";

import {
    LockKeyhole,
    Eye,
    EyeOff,
    ArrowRight,
    LoaderCircle
} from "lucide-react";

import API from "../services/api";

import "./Login.css";

function ResetPassword() {

    const navigate = useNavigate();

    const [searchParams] = useSearchParams();

    const token = searchParams.get("token") || "";

    const [password, setPassword] = useState("");

    const [confirmPassword, setConfirmPassword] = useState("");

    const [showPassword, setShowPassword] = useState(false);

    const [showConfirmPassword, setShowConfirmPassword] =
        useState(false);

    const [loading, setLoading] = useState(false);

    const [error, setError] = useState("");

    const [success, setSuccess] = useState("");

    const handleSubmit = async (e) => {

        e.preventDefault();

        setError("");
        setSuccess("");

        if (!token) {
            setError("Password reset token is missing.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        if (
            password.length < 8 ||
            !/[A-Z]/.test(password) ||
            !/[a-z]/.test(password) ||
            !/[0-9]/.test(password) ||
            !/[^A-Za-z0-9]/.test(password)
        ) {
            setError(
                "Password must contain uppercase, lowercase, number, special character and at least 8 characters."
            );
            return;
        }

        try {

            setLoading(true);

            const response = await API.post(
                `/auth/reset-password/${encodeURIComponent(token)}`,
                {
                    token,
                    newPassword: password
                }
            );

            setSuccess(
                response.data.message ||
                "Password reset successfully."
            );

            setPassword("");
            setConfirmPassword("");

            setTimeout(() => {
                navigate("/login", {
                    replace: true
                });
            }, 1800);

        } catch (err) {

            setError(
                err.response?.data?.message ||
                "Password reset failed. The token may be invalid or expired."
            );

        } finally {

            setLoading(false);
        }
    };

    return (

        <div className="login-page">

            <div className="login-card">

                <div className="login-header">

                    <div className="login-logo">
                        <LockKeyhole size={26} />
                    </div>

                    <h1>Reset Password</h1>

                    <p>
                        Create a new secure password for your account.
                    </p>

                </div>

                {!token ? (

                    <div className="login-error">
                        Password reset token is missing.
                        <br />

                        <Link to="/forgot-password">
                            Request a new reset token
                        </Link>
                    </div>

                ) : (

                    <form onSubmit={handleSubmit}>

                        <div className="form-group">

                            <label htmlFor="password">
                                New Password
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
                                    placeholder="Enter new password"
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
                                >
                                    {showPassword
                                        ? <EyeOff size={19} />
                                        : <Eye size={19} />}
                                </button>

                            </div>

                        </div>

                        <div className="form-group">

                            <label htmlFor="confirmPassword">
                                Confirm New Password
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
                                    placeholder="Confirm new password"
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
                                >
                                    {showConfirmPassword
                                        ? <EyeOff size={19} />
                                        : <Eye size={19} />}
                                </button>

                            </div>

                        </div>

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

                        {error && (
                            <div className="login-error" role="alert">
                                {error}
                            </div>
                        )}

                        {success && (
                            <div className="login-success" role="status">
                                {success}
                            </div>
                        )}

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
                                    Updating Password...
                                </>
                            ) : (
                                <>
                                    Reset Password
                                    <ArrowRight size={19} />
                                </>
                            )}

                        </button>

                    </form>

                )}

                <div className="login-footer">

                    <Link to="/login">
                        ← Back to Login
                    </Link>

                </div>

            </div>

        </div>
    );
}

export default ResetPassword;