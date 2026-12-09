import React from "react";

import {
    Plus,
    Pencil,
    RefreshCw,
    Flag,
    UserCheck,
    Trash2,
    UserPlus,
    UserMinus
} from "lucide-react";

import { timeAgo } from "./NotificationBell";

import "./Realtime.css";

const ACTION_ICONS = {
    task_created: Plus,
    task_updated: Pencil,
    task_status_changed: RefreshCw,
    task_priority_changed: Flag,
    task_assigned: UserCheck,
    task_deleted: Trash2,
    member_added: UserPlus,
    member_deactivated: UserMinus
};

export default function ActivityFeed({
    activities,
    onlineUsers,
    connected
}) {

    return (
        <div className="rt-activity-layout">

            {/* LIVE FEED */}

            <div className="rt-card">

                <div className="rt-card-header">
                    <h3>Live Activity</h3>

                    <span className={`rt-live ${connected ? "on" : "off"}`}>
                        <span className="rt-live-dot" />
                        {connected ? "Live" : "Reconnecting..."}
                    </span>
                </div>

                {activities.length === 0 ? (
                    <p className="rt-empty">
                        No team activity yet. Actions will appear here
                        instantly.
                    </p>
                ) : (
                    <ul className="rt-feed">
                        {activities.map((item) => {
                            const Icon =
                                ACTION_ICONS[item.action] || Pencil;

                            return (
                                <li key={item._id} className="rt-feed-item">
                                    <span className={`rt-feed-icon ${item.action}`}>
                                        <Icon size={16} />
                                    </span>

                                    <div>
                                        <p>{item.message}</p>
                                        <small>{timeAgo(item.createdAt)}</small>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            {/* ONLINE NOW */}

            <div className="rt-card">

                <div className="rt-card-header">
                    <h3>Online Now</h3>
                    <span className="rt-count">{onlineUsers.length}</span>
                </div>

                {onlineUsers.length === 0 ? (
                    <p className="rt-empty">Nobody is online.</p>
                ) : (
                    <ul className="rt-online-list">
                        {onlineUsers.map((person) => (
                            <li key={person.id}>
                                <span className="rt-avatar">
                                    {person.name?.charAt(0)?.toUpperCase()}
                                    <span className="rt-online-dot" />
                                </span>

                                <div>
                                    <strong>{person.name}</strong>
                                    <small>{person.role}</small>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

        </div>
    );
}