import "./helpers/env.js";

import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import app from "../server.js";

import {
    connectTestDb,
    clearTestDb,
    disconnectTestDb
} from "./helpers/db.js";

import { createAccount, bearer } from "./helpers/factory.js";

describe("RBAC: admin / manager / member permissions", () => {

    let admin, manager, alice, bob;

    before(connectTestDb);
    after(disconnectTestDb);

    beforeEach(async () => {
        await clearTestDb();

        admin = await createAccount(app, { role: "admin" });
        manager = await createAccount(app, { role: "manager" });
        alice = await createAccount(app, { role: "member", name: "Alice" });
        bob = await createAccount(app, { role: "member", name: "Bob" });
    });

    const createTask = (account, body) =>
        request(app)
            .post("/api/tasks")
            .set(bearer(account.token))
            .send(body);

    // ---------------- creating / assigning ----------------

    it("manager can create a task and assign it to a member", async () => {
        const res = await createTask(manager, {
            title: "Design homepage",
            assignedTo: alice.id
        });

        assert.equal(res.status, 201);
        assert.equal(res.body.task.assignedTo._id, alice.id);
    });

    it("admin can create a task and assign it to a member", async () => {
        const res = await createTask(admin, {
            title: "Admin task",
            assignedTo: alice.id
        });

        assert.equal(res.status, 201);
        assert.equal(res.body.task.assignedTo._id, alice.id);
    });

    it("member cannot assign a task to someone else", async () => {
        const res = await createTask(alice, {
            title: "Sneaky",
            assignedTo: bob.id
        });

        assert.equal(res.status, 403);
    });

    it("a task created by a member is assigned to that member", async () => {
        const res = await createTask(alice, { title: "My own task" });

        assert.equal(res.status, 201);
        assert.equal(res.body.task.assignedTo._id, alice.id);
    });

    it("rejects assigning to a deactivated or non-member user", async () => {
        const res = await createTask(manager, {
            title: "Bad assignee",
            assignedTo: manager.id
        });

        assert.equal(res.status, 400);
    });

    it("requires a task title", async () => {
        const res = await createTask(manager, { title: "   " });

        assert.equal(res.status, 400);
    });

    // ---------------- visibility ----------------

    it("member only sees their own tasks; manager and admin see all", async () => {
        await createTask(manager, { title: "For Alice", assignedTo: alice.id });
        await createTask(manager, { title: "For Bob", assignedTo: bob.id });

        const get = (account) =>
            request(app).get("/api/tasks").set(bearer(account.token));

        assert.equal((await get(alice)).body.count, 1);
        assert.equal((await get(bob)).body.count, 1);
        assert.equal((await get(manager)).body.count, 2);
        assert.equal((await get(admin)).body.count, 2);
    });

    it("member cannot read another member's task by id", async () => {
        const created = await createTask(manager, {
            title: "Private",
            assignedTo: alice.id
        });

        const res = await request(app)
            .get(`/api/tasks/${created.body.task._id}`)
            .set(bearer(bob.token));

        assert.equal(res.status, 404);
    });

    // ---------------- editing ----------------

    it("member cannot edit or delete another member's task", async () => {
        const created = await createTask(alice, { title: "Alice task" });
        const id = created.body.task._id;

        const edit = await request(app)
            .put(`/api/tasks/${id}`)
            .set(bearer(bob.token))
            .send({ status: "Completed" });

        const del = await request(app)
            .delete(`/api/tasks/${id}`)
            .set(bearer(bob.token));

        assert.equal(edit.status, 404);
        assert.equal(del.status, 404);
    });

    it("assignee can change status/priority but not the title of a manager's task", async () => {
        const created = await createTask(manager, {
            title: "Original title",
            assignedTo: alice.id
        });
        const id = created.body.task._id;

        const res = await request(app)
            .put(`/api/tasks/${id}`)
            .set(bearer(alice.token))
            .send({ status: "In Progress", priority: "High", title: "Hacked" });

        assert.equal(res.status, 200);
        assert.equal(res.body.task.status, "In Progress");
        assert.equal(res.body.task.priority, "High");
        assert.equal(res.body.task.title, "Original title");
    });

    it("member cannot reassign a task", async () => {
        const created = await createTask(alice, { title: "Mine" });

        const res = await request(app)
            .put(`/api/tasks/${created.body.task._id}`)
            .set(bearer(alice.token))
            .send({ assignedTo: bob.id });

        assert.equal(res.status, 403);
    });

    it("member can edit and delete a task they created", async () => {
        const created = await createTask(alice, { title: "Draft" });
        const id = created.body.task._id;

        const edit = await request(app)
            .put(`/api/tasks/${id}`)
            .set(bearer(alice.token))
            .send({ title: "Final" });

        const del = await request(app)
            .delete(`/api/tasks/${id}`)
            .set(bearer(alice.token));

        assert.equal(edit.status, 200);
        assert.equal(edit.body.task.title, "Final");
        assert.equal(del.status, 200);
    });

    it("manager can reassign any task from one member to another", async () => {
        const created = await createTask(manager, {
            title: "Move me",
            assignedTo: alice.id
        });

        const res = await request(app)
            .put(`/api/tasks/${created.body.task._id}`)
            .set(bearer(manager.token))
            .send({ assignedTo: bob.id });

        assert.equal(res.status, 200);
        assert.equal(res.body.task.assignedTo._id, bob.id);
    });

    // ---------------- deleting ----------------

    it("member cannot delete a manager-created task, manager can", async () => {
        const created = await createTask(manager, {
            title: "Manager task",
            assignedTo: alice.id
        });
        const id = created.body.task._id;

        const byMember = await request(app)
            .delete(`/api/tasks/${id}`)
            .set(bearer(alice.token));

        const byManager = await request(app)
            .delete(`/api/tasks/${id}`)
            .set(bearer(manager.token));

        assert.equal(byMember.status, 404);
        assert.equal(byManager.status, 200);
    });

    it("rejects an invalid task id", async () => {
        const res = await request(app)
            .get("/api/tasks/not-an-id")
            .set(bearer(manager.token));

        assert.equal(res.status, 400);
    });

    // ---------------- member management ----------------

    it("only admin and manager can list members", async () => {
        const as = (account) =>
            request(app).get("/api/members").set(bearer(account.token));

        assert.equal((await as(alice)).status, 403);
        assert.equal((await as(manager)).status, 200);
        assert.equal((await as(admin)).status, 200);
    });

    it("member cannot add a member, manager can", async () => {
        const body = {
            name: "New Member",
            email: "newmember@test.com",
            password: "Test@12345x"
        };

        const byMember = await request(app)
            .post("/api/members")
            .set(bearer(alice.token))
            .send(body);

        const byManager = await request(app)
            .post("/api/members")
            .set(bearer(manager.token))
            .send(body);

        assert.equal(byMember.status, 403);
        assert.equal(byManager.status, 201);
    });
});