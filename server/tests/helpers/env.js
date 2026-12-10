// Must be imported BEFORE ../server.js so the app sees test settings.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-1234567890";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret-1234567890";