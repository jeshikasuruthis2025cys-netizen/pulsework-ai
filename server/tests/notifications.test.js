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

describe("Notifications and team activity", () => {

    let manager, alice, bob;

    before(connectTestDb);
    after(disconnectTestDb);

    beforeEach(async () => {
        await clearTestDb();

        manager = await createAccount(app, { role: "manager", name: "Manager" });
        alice = await createAccount(app, { role: "member", name: "Alice" });
        bob = await createAccount(app, { role: "member", name: "Bob" });
    });

    const getNotifications = (account) =>
        request(app).get("/api/notifications").set(bearer(account.token));

    const assignTask = (title = "Design homepage") =>
        request(app)
            .post("/api/tasks")
            .set(bearer(manager.token))
            .send({ title, assignedTo: alice.id });

    it("assigning a task notifies the assignee only", async () => {
        await assignTask();

        const forAlice = await getNotifications(alice);
        const forBob = await getNotifications(bob);
        const forManager = await getNotifications(manager);

        assert.equal(forAlice.body.unreadCount, 1);
        assert.equal(forAlice.body.notifications[0].type, "task_assigned");
        assert.equal(forBob.body.unreadCount, 0);
        assert.equal(forManager.body.unreadCount, 0);
    });

    it("member changing status notifies the manager who created the task", async () => {
        const created = await assignTask();

        await request(app)
            .put(`/api/tasks/${created.body.task._id}`)
            .set(bearer(alice.token))
            .send({ status: "In Progress" });

        const forManager = await getNotifications(manager);

        assert.equal(forManager.body.unreadCount, 1);
        assert.equal(
            forManager.body.notifications[0].type,
            "task_status_changed"
        );
    });

    it("reassigning notifies the new and the previous assignee", async () => {
        const created = await assignTask();

        await request(app)
            .put(`/api/tasks/${created.body.task._id}`)
            .set(bearer(manager.token))
            .send({ assignedTo: bob.id });

        const types = async (account) =>
            (await getNotifications(account)).body.notifications.map(
                (n) => n.type
            );

        assert.ok((await types(bob)).includes("task_assigned"));
        assert.ok((await types(alice)).includes("task_unassigned"));
    });

    it("deleting a task notifies the assignee", async () => {
        const created = await assignTask();

        await request(app)
            .delete(`/api/tasks/${created.body.task._id}`)
            .set(bearer(manager.token));

        const types = (await getNotifications(alice)).body.notifications.map(
            (n) => n.type
        );

        assert.ok(types.includes("task_deleted"));
    });

    it("marking a notification read updates the unread count", async () => {
        await assignTask();

        const list = await getNotifications(alice);
        const id = list.body.notifications[0]._id;

        const res = await request(app)
            .patch(`/api/notifications/${id}/read`)
            .set(bearer(alice.token));

        assert.equal(res.status, 200);
        assert.equal(res.body.unreadCount, 0);
    });

    it("a user cannot mark someone else's notification as read", async () => {
        await assignTask();

        const list = await getNotifications(alice);
        const id = list.body.notifications[0]._id;

        const res = await request(app)
            .patch(`/api/notifications/${id}/read`)
            .set(bearer(bob.token));

        assert.equal(res.status, 404);

        // still unread for Alice
        assert.equal((await getNotifications(alice)).body.unreadCount, 1);
    });

    it("read-all clears every unread notification", async () => {
        await assignTask("Task one");
        await assignTask("Task two");

        assert.equal((await getNotifications(alice)).body.unreadCount, 2);

        const res = await request(app)
            .patch("/api/notifications/read-all")
            .set(bearer(alice.token));

        assert.equal(res.status, 200);
        assert.equal(res.body.unreadCount, 0);
    });

    it("rejects an invalid notification id", async () => {
        const res = await request(app)
            .patch("/api/notifications/not-an-id/read")
            .set(bearer(alice.token));

        assert.equal(res.status, 400);
    });

    it("notifications require login", async () => {
        const res = await request(app).get("/api/notifications");

        assert.equal(res.status, 401);
    });

    it("team activity is manager-only and records task actions", async () => {
        await assignTask();

        const byMember = await request(app)
            .get("/api/activity")
            .set(bearer(alice.token));

        const byManager = await request(app)
            .get("/api/activity")
            .set(bearer(manager.token));

        assert.equal(byMember.status, 403);
        assert.equal(byManager.status, 200);
        assert.ok(byManager.body.activities.length >= 1);
        assert.match(byManager.body.activities[0].message, /Design homepage/);
    });
});