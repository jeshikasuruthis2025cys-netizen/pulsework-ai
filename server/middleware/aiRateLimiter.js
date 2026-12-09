import { rateLimit } from "express-rate-limit";

const aiRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 5,
    keyGenerator: (req) => req.user.id,

    standardHeaders: true,
    legacyHeaders: false,

    message: {
        success: false,
        message: "AI chat limit reached. Try again in a minute."
    }
});

export default aiRateLimiter;