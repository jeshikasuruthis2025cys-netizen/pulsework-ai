import bcrypt from "bcryptjs";
import request from "supertest";
import User from "../../models/User.js";

export const PASSWORD = "Test@12345x";

let counter = 0;

// Creates a user directly in the DB (fast, no rate limits).
export const createUser = async ({
    role = "member",
    name,
    isActive = true
} = {}) => {

    counter += 1;

    const email = `${role}${counter}_${Date.now()}@test.com`;

    const user = await User.create({
        name: name || `${role} ${counter}`,
        email,
        password: await bcrypt.hash(PASSWORD, 4),
        role,
        isActive,
        tokenVersion: 0
    });

    return { user, email, password: PASSWORD };
};

// Creates a user AND logs in through the real /login endpoint.
export const createAccount = async (app, options) => {

    const account = await createUser(options);

    const response = await request(app)
        .post("/api/auth/login")
        .send({ email: account.email, password: account.password });

    return {
        ...account,
        id: account.user._id.toString(),
        name: account.user.name,
        token: response.body.accessToken
    };
};

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });