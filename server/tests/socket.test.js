import "./helpers/env.js";

import http from "node:http";
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { io as connect } from "socket.io-client";

import app from "../server.js";
import { initSocket, getIO } from "../socket/index.js";

import {
    connectTestDb,
    clearTestDb,
    disconnectTestDb
} from "./helpers/db.js";

import { createAccount, bearer } from "./helpers/factory.js";

// Waits for ONE event, fails if it does not arrive in time.
const waitFor = (socket, event, ms = 2000) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(
            () => reject(new Error(`Timed out waiting for "${event}"`)),
            ms
        );

        socket.once(event, (payload) => {
            clearTimeout(timer);
            resolve(payload);
        });
    });

// Resolves true if the event does NOT arrive within the given time.
const neverReceives = (socket, event, ms = 600) =>
    new Promise((resolve) => {
        const handler = () => resolve(false);
        socket.once(event, handler);

        setTimeout(() => {
            socket.off(event, handler);
            resolve(true);
        }, ms);
    });

describe("Socket.IO: live events and room security", () => {

    let server, url, manager, alice, bob;
    const sockets = [];

    const open = async (token) => {
        const socket = connect(url, {
            auth: { token },
            reconnection: false,
            forceNew: true
        });

        sockets.push(socket);

        await waitFor(socket, "connect");

        return socket;
    };

    before(async () => {
        await connectTestDb();

        server = http.createServer(app);
        initSocket(server, ["http://localhost:5173"]);

        await new Promise((resolve) => server.listen(0, resolve));

        url = `http://localhost:${server.address().port}`;
    });

    after(async () => {
        getIO()?.close();
        await new Promise((resolve) => server.close(resolve));
        await disconnectTestDb();
    });

    beforeEach(async () => {
        await clearTestDb();

        manager = await createAccount(app, { role: "manager", name: "Manager" });
        alice = await createAccount(app, { role: "member", name: "Alice" });
        bob = await createAccount(app, { role: "member", name: "Bob" });
    });

    afterEach(() => {
        sockets.splice(0).forEach((socket) => socket.close());
    });

    it("rejects a connection with a bad token", async () => {
        const socket = connect(url, {
            auth: { token: "garbage" },
            reconnection: false,
            forceNew: true
        });

        sockets.push(socket);

        const error = await waitFor(socket, "connect_error");

        assert.equal(error.data.code, "AUTH_FAILED");
    });

    it("rejects a connection with no token", async () => {
        const socket = connect(url, { reconnection: false, forceNew: true });

        sockets.push(socket);

        const error = await waitFor(socket, "connect_error");

        assert.equal(error.data.code, "AUTH_FAILED");
    });

    it("assignee gets an instant notification and the task card event", async () => {
        const aliceSocket = await open(alice.token);

        const notification = waitFor(aliceSocket, "notification:new");
        const taskEvent = waitFor(aliceSocket, "task:created");

        await request(app)
            .post("/api/tasks")
            .set(bearer(manager.token))
            .send({ title: "Live task", assignedTo: alice.id });

        const { notification: n, unreadCount } = await notification;

        assert.equal(n.type, "task_assigned");
        assert.equal(unreadCount, 1);
        assert.equal((await taskEvent).title, "Live task");
    });

    it("an unrelated member receives nothing", async () => {
        const bobSocket = await open(bob.token);

        const quietNotification = neverReceives(bobSocket, "notification:new");
        const quietTask = neverReceives(bobSocket, "task:created");

        await request(app)
            .post("/api/tasks")
            .set(bearer(manager.token))
            .send({ title: "Not for Bob", assignedTo: alice.id });

        assert.equal(await quietNotification, true);
        assert.equal(await quietTask, true);
    });

    it("managers get the live activity feed, members never do", async () => {
        const managerSocket = await open(manager.token);
        const aliceSocket = await open(alice.token);

        const managerFeed = waitFor(managerSocket, "activity:new");
        const aliceQuiet = neverReceives(aliceSocket, "activity:new");

        await request(app)
            .post("/api/tasks")
            .set(bearer(manager.token))
            .send({ title: "Feed task", assignedTo: alice.id });

        assert.match((await managerFeed).message, /Feed task/);
        assert.equal(await aliceQuiet, true);
    });

    it("manager sees a live status change made by a member", async () => {
        const created = await request(app)
            .post("/api/tasks")
            .set(bearer(manager.token))
            .send({ title: "Status task", assignedTo: alice.id });

        const managerSocket = await open(manager.token);

        const updated = waitFor(managerSocket, "task:updated");
        const notification = waitFor(managerSocket, "notification:new");

        await request(app)
            .put(`/api/tasks/${created.body.task._id}`)
            .set(bearer(alice.token))
            .send({ status: "In Progress" });

        assert.equal((await updated).status, "In Progress");
        assert.equal(
            (await notification).notification.type,
            "task_status_changed"
        );
    });

    it("marking read syncs the badge to the user's other tabs", async () => {
        await request(app)
            .post("/api/tasks")
            .set(bearer(manager.token))
            .send({ title: "Badge task", assignedTo: alice.id });

        const otherTab = await open(alice.token);
        const sync = waitFor(otherTab, "notification:sync");

        await request(app)
            .patch("/api/notifications/read-all")
            .set(bearer(alice.token));

        assert.equal((await sync).unreadCount, 0);
    });

    it("a deactivated member's socket is disconnected immediately", async () => {
        const bobSocket = await open(bob.token);
        const closed = waitFor(bobSocket, "disconnect");

        await request(app)
            .delete(`/api/members/${bob.id}`)
            .set(bearer(manager.token));

        await closed;

        assert.equal(bobSocket.connected, false);
    });
});