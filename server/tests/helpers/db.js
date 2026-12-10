import mongoose from "mongoose";

let memoryServer = null;

// Uses an in-memory MongoDB by default.
// Set TEST_MONGO_URI to use your own LOCAL MongoDB instead.
export const connectTestDb = async () => {

    let uri = process.env.TEST_MONGO_URI;

    if (!uri) {
        const { MongoMemoryServer } = await import("mongodb-memory-server");
        memoryServer = await MongoMemoryServer.create();
        uri = memoryServer.getUri();
    }

    // Safety: never run destructive tests against a remote / Atlas database
    if (!/(127\.0\.0\.1|localhost)/.test(uri)) {
        throw new Error("Refusing to run tests against a non-local database.");
    }

    await mongoose.connect(uri, {
        dbName: `pulseworks_test_${process.pid}`
    });
};

export const clearTestDb = async () => {
    const collections = Object.values(mongoose.connection.collections);
    await Promise.all(collections.map((c) => c.deleteMany({})));
};

export const disconnectTestDb = async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();

    if (memoryServer) await memoryServer.stop();
};