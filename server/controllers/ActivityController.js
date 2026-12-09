import Activity from "../models/Activity.js";

export const getActivity = async (req, res) => {
    try {
        const requestedLimit = Number.parseInt(req.query.limit, 10);
        const limit = Number.isFinite(requestedLimit)
            ? Math.min(Math.max(requestedLimit, 1), 100)
            : 50;

        const activities = await Activity.find()
            .populate("actor", "name email role")
            .populate("targetUser", "name email role")
            .sort({ createdAt: -1 })
            .limit(limit);

        return res.status(200).json({
            success: true,
            count: activities.length,
            activities
        });
    } catch (error) {
        console.error("GET ACTIVITY ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to fetch team activity."
        });
    }
};
