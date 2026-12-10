import Activity from "../models/Activity.js";

// GET /api/activity  (managers only - enforced in the route)
export const getActivity = async (req, res) => {
    try {
        const limit = Math.min(
            Math.max(parseInt(req.query.limit, 10) || 50, 1),
            200
        );

        const activities = await Activity.find()
            .populate("actor", "name role")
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
            message: "Unable to fetch team activity"
        });
    }
};