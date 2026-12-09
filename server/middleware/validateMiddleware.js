const validateMiddleware = (schema) => {
    return (req, res, next) => {
        const result = schema.safeParse(req.body);

        if (!result.success) {
            const messages = result.error.issues.map(
                (issue) => issue.message
            );

            return res.status(400).json({
                success: false,
                // First problem is shown to the user as the main message
                message: messages[0] || "Validation failed",
                errors: messages
            });
        }

        req.body = result.data;

        next();
    };
};

export default validateMiddleware;