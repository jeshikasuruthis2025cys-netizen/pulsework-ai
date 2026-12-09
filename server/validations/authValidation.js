import { z } from "zod";

const strongPassword = z
    .string()
    .min(8, "Password must contain at least 8 characters")
    .max(128, "Password must not exceed 128 characters")
    .regex(/[A-Z]/, "Include one uppercase letter")
    .regex(/[a-z]/, "Include one lowercase letter")
    .regex(/[0-9]/, "Include one number")
    .regex(/[^A-Za-z0-9]/, "Include one special character");

export const registerSchema = z.object({
    name: z.string()
        .trim()
        .min(2, "Name must contain at least 2 characters")
        .max(100, "Name is too long"),

    email: z.string()
        .trim()
        .email("Enter a valid email address")
        .transform(value => value.toLowerCase()),

    password: strongPassword,
    role: z.enum(["admin", "manager", "member"]).optional().default("member")
});

export const loginSchema = z.object({
    email: z.string()
        .trim()
        .email("Enter a valid email address")
        .transform(value => value.toLowerCase()),

    password: z.string().min(1, "Password is required")
});

export const updatePasswordSchema = z.object({
    currentPassword: z.string().min(1),
    newPassword: strongPassword
});

export const forgotPasswordSchema = z.object({
    email: z.string().trim().email()
});

export const resetPasswordSchema = z.object({
    token: z.string().min(1),
    newPassword: strongPassword
});