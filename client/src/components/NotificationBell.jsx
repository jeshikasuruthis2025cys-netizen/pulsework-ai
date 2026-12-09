import React, { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

import "./Realtime.css";

export const timeAgo = (date) => {
    const seconds = Math.max(
        1,
        Math.floor((Date.now() - new Date(date).getTime()) / 1000)
    );

    if (seconds < 60) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;

    return new Date(date).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short"
    });
};

export default function NotificationBell({
    notifications,
    unreadCount,
    onItemClick,
    onMarkAllRead
}) {

    const [open, setOpen] = useState(false);
    const wrapperRef = useRef(null);

    // Close when clicking outside
    useEffect(() => {
        if (!open) return undefined;

        const handleClick = (event) => {
            if (
                wrapperRef.current &&
                !wrapperRef.current.contains(event.target)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener("mousedown", handleClick);

        return () =>
            document.removeEventListener("mousedown", handleClick);
    }, [open]);

    return (
        <div className="rt-bell-wrapper" ref={wrapperRef}>

            <button
                type="button"
                className="rt-bell-button"
                onClick={() => setOpen((value) => !value)}
                aria-label={`Notifications, ${unreadCount} unread`}
                title="Notifications"
            >
                <Bell size={19} />

                {unreadCount > 0 && (
                    <span className="rt-badge" key={unreadCount}>
                        {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                )}
            </button>

            {open && (
                <div className="rt-dropdown" role="dialog">

                    <div className="rt-dropdown-header">
                        <strong>Notifications</strong>

                        <button
                            type="button"
                            className="rt-link-button"
                            onClick={onMarkAllRead}
                            disabled={unreadCount === 0}
                        >
                            <CheckCheck size={15} />
                            Mark all read
                        </button>
                    </div>

                    <div className="rt-dropdown-list">

                        {notifications.length === 0 && (
                            <p className="rt-empty">
                                You're all caught up.
                            </p>
                        )}

                        {notifications.map((item) => (
                            <button
                                type="button"
                                key={item._id}
                                className={`rt-notification ${item.isRead ? "" : "unread"}`}
                                onClick={() => {
                                    onItemClick(item);
                                    setOpen(false);
                                }}
                            >
                                <span className="rt-dot" />

                                <span className="rt-notification-body">
                                    <strong>{item.title}</strong>
                                    <span>{item.message}</span>
                                    <small>{timeAgo(item.createdAt)}</small>
                                </span>
                            </button>
                        ))}

                    </div>
                </div>
            )}
        </div>
    );
}