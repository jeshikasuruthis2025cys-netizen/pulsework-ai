import "./helpers/env.js";

import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import app from "../server.js";
import User from "../models/User.js";

import {
    connectTestDb,
    clearTestDb,
    disconnectTestDb
} from "./helpers/db.js";

import { createUser, bearer, PASSWORD } from "./helpers/factory.js";

describe("Auth: register, login, role security", () => {

    before(connectTestDb);
    beforeEach(clearTestDb);
    after(disconnectTestDb);

    // NOTE: /register is rate limited (10 per 15 min per process),
    // so keep the number of register calls in this file below 10.

    it("registers a member", async () => {
        const res = await request(app).post("/api/auth/register").send({
            name: "Alice",
            email: "alice@test.com",
            password: PASSWORD,
            role: "member"
        });

        assert.equal(res.status, 201);
        assert.equal(res.body.user.role, "member");
    });

    it("registers a manager when role=manager is selected", async () => {
        const res = await request(app).post("/api/auth/register").send({
            name: "Mina",
            email: "mina@test.com",
            password: PASSWORD,
            role: "manager"
        });

        assert.equal(res.status, 201);
        assert.equal(res.body.user.role, "manager");
    });

    it("defaults to member when no role is sent", async () => {
        const res = await request(app).post("/api/auth/register").send({
            name: "Bob",
            email: "bob@test.com",
            password: PASSWORD
        });

        assert.equal(res.status, 201);
        assert.equal(res.body.user.role, "member");
    });

    it("never lets anyone self-register as admin", async () => {
        const res = await request(app).post("/api/auth/register").send({
            name: "Eve",
            email: "eve@test.com",
            password: PASSWORD,
            role: "admin"
        });

        assert.equal(res.status, 400);
        assert.equal(await User.countDocuments({ email: "eve@test.com" }), 0);
    });

    it("rejects a weak password with a readable message", async () => {
        const res = await request(app).post("/api/auth/register").send({
            name: "Weak",
            email: "weak@test.com",
            password: "abc",
            role: "member"
        });

        assert.equal(res.status, 400);
        assert.notEqual(res.body.message, "Validation failed");
    });

    it("rejects a duplicate email", async () => {
        const body = {
            name: "Dup",
            email: "dup@test.com",
            password: PASSWORD,
            role: "member"
        };

        await request(app).post("/api/auth/register").send(body);
        const res = await request(app).post("/api/auth/register").send(body);

        assert.equal(res.status, 409);
    });

    it("logs in and returns an access token and the role", async () => {
        const { email, password } = await createUser({ role: "manager" });

        const res = await request(app)
            .post("/api/auth/login")
            .send({ email, password });

        assert.equal(res.status, 200);
        assert.ok(res.body.accessToken);
        assert.equal(res.body.user.role, "manager");
    });

    it("rejects a wrong password", async () => {
        const { email } = await createUser();

        const res = await request(app)
            .post("/api/auth/login")
            .send({ email, password: "Wrong@12345x" });

        assert.equal(res.status, 401);
    });

    it("blocks a deactivated account from logging in", async () => {
        const { email, password } = await createUser({ isActive: false });

        const res = await request(app)
            .post("/api/auth/login")
            .send({ email, password });

        assert.equal(res.status, 401);
    });

    it("forgot-password then reset-password lets the user log in with the new password", async () => {
        const { email, password } = await createUser();

        const forgot = await request(app)
            .post("/api/auth/forgot-password")
            .send({ email });

        assert.equal(forgot.status, 200);
        assert.ok(forgot.body.developmentResetToken);

        const reset = await request(app)
            .post("/api/auth/reset-password")
            .send({
                token: forgot.body.developmentResetToken,
                newPassword: "NewPass@12345x"
            });

        assert.equal(reset.status, 200);

        const oldLogin = await request(app)
            .post("/api/auth/login")
            .send({ email, password });

        const newLogin = await request(app)
            .post("/api/auth/login")
            .send({ email, password: "NewPass@12345x" });

        assert.equal(oldLogin.status, 401);
        assert.equal(newLogin.status, 200);
    });

    it("rejects an invalid reset token", async () => {
        const res = await request(app)
            .post("/api/auth/reset-password")
            .send({ token: "not-a-real-token", newPassword: "NewPass@12345x" });

        assert.equal(res.status, 400);
    });

    it("blocks protected routes without a token", async () => {
        const res = await request(app).get("/api/tasks");

        assert.equal(res.status, 401);
    });

    it("blocks protected routes with a garbage token", async () => {
        const res = await request(app)
            .get("/api/tasks")
            .set(bearer("not-a-real-token"));

        assert.equal(res.status, 401);
    });
});