import React, { useEffect, useRef, useState } from "react";
import {
    Bot,
    CircleAlert,
    FolderOpen,
    ListChecks,
    LoaderCircle,
    MessageSquare,
    Send,
    Sparkles,
    TrendingUp,
    User
} from "lucide-react";

import API from "../services/api";

import "./AIChatbox.css";

const MAX_MESSAGE_LENGTH = 2000;

const quickActions = [
    {
        icon: ListChecks,
        title: "Analyse my tasks",
        detail: "Review status and priorities",
        prompt: "Review my task status and priorities."
    },
    {
        icon: FolderOpen,
        title: "Analyse my workload",
        detail: "Understand my task progress",
        prompt: "Summarize my current task workload."
    },
    {
        icon: CircleAlert,
        title: "Find overdue tasks",
        detail: "Identify missed deadlines",
        prompt: "Which of my tasks are overdue?"
    },
    {
        icon: TrendingUp,
        title: "Productivity suggestions",
        detail: "Get recommendations to work better",
        prompt: "Give me productivity suggestions based on my tasks."
    }
];

const suggestedPrompts = [
    "Help me create a task description.",
    "How can I improve my productivity?",
    "Explain the importance of project planning.",
    "Give me tips for managing team tasks."
];

const getErrorMessage = (error) =>
    error?.response?.data?.message ||
    "The AI assistant could not respond. Please try again.";

function AIChatbox({ tasks, user }) {
    const [messages, setMessages] = useState([]);
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const messagesEndRef = useRef(null);
    const composerRef = useRef(null);
    const firstName = user?.name?.trim().split(/\s+/)[0] || "there";

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, loading]);

    const sendMessage = async (event) => {
        event.preventDefault();

        const text = message.trim();
        if (!text || loading) return;

        setLoading(true);
        setError("");

        try {
            const response = await API.post("/ai-chat", {
                message: text,
                history: messages.slice(-10).map((item) => ({
                    role: item.role === "assistant" ? "model" : "user",
                    text: item.text
                })),
                tasks
            });

            const answer = response.data?.reply;
            if (typeof answer !== "string" || !answer.trim()) {
                throw new Error("The AI assistant returned an empty response.");
            }

            setMessages((currentMessages) => [
                ...currentMessages,
                { role: "user", text },
                { role: "assistant", text: answer.trim() }
            ]);
            setMessage("");
        } catch (requestError) {
            setError(getErrorMessage(requestError));
        } finally {
            setLoading(false);
        }
    };

    return (
        <section className="ai-chatbox" aria-labelledby="ai-chatbox-title">
            <header className="ai-chatbox-header">
                <div className="ai-chatbox-heading-icon">
                    <Sparkles size={20} aria-hidden="true" />
                </div>
                <div>
                    <h2 id="ai-chatbox-title">PulseWorks AI</h2>
                    <p>Ask about your tasks, priorities, or planning.</p>
                </div>
            </header>

            <div className="ai-chatbox-messages" aria-live="polite">
                {messages.length === 0 ? (
                    <div className="ai-chatbox-welcome">
                        <div className="ai-chatbox-welcome-content">
                            <div className="ai-chatbox-welcome-icon">
                                <Sparkles size={30} aria-hidden="true" />
                            </div>
                            <h3>Hello, {firstName} ✨</h3>
                            <p className="ai-chatbox-welcome-description">
                                Ask about your tasks, productivity, or planning.
                            </p>

                            <section
                                className="ai-chatbox-prompt-section"
                                aria-labelledby="ai-chatbox-quick-actions"
                            >
                                <h4 id="ai-chatbox-quick-actions">Quick actions</h4>
                                <div className="ai-chatbox-action-grid">
                                    {quickActions.map(({ icon: Icon, title, detail, prompt }) => (
                                        <button
                                            className="ai-chatbox-action"
                                            key={title}
                                            type="button"
                                            onClick={() => {
                                                setMessage(prompt);
                                                composerRef.current?.focus();
                                            }}
                                        >
                                            <span className="ai-chatbox-action-icon">
                                                <Icon size={20} aria-hidden="true" />
                                            </span>
                                            <span className="ai-chatbox-action-copy">
                                                <strong>{title}</strong>
                                                <small>{detail}</small>
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </section>

                            <section
                                className="ai-chatbox-prompt-section ai-chatbox-try-section"
                                aria-labelledby="ai-chatbox-try-prompts"
                            >
                                <h4 id="ai-chatbox-try-prompts">Try asking</h4>
                                <div className="ai-chatbox-suggestion-grid">
                                    {suggestedPrompts.map((prompt) => (
                                        <button
                                            className="ai-chatbox-suggestion"
                                            key={prompt}
                                            type="button"
                                            onClick={() => {
                                                setMessage(prompt);
                                                composerRef.current?.focus();
                                            }}
                                        >
                                            <MessageSquare size={17} aria-hidden="true" />
                                            <span>{prompt}</span>
                                        </button>
                                    ))}
                                </div>
                            </section>
                        </div>
                    </div>
                ) : (
                    messages.map((item, index) => (
                        <div
                            className={`ai-chatbox-message ai-chatbox-message-${item.role}`}
                            key={`${item.role}-${index}`}
                        >
                            <span className="ai-chatbox-avatar" aria-hidden="true">
                                {item.role === "assistant" ? (
                                    <Bot size={16} />
                                ) : (
                                    <User size={16} />
                                )}
                            </span>
                            <p>{item.text}</p>
                        </div>
                    ))
                )}

                {loading && (
                    <div className="ai-chatbox-thinking" role="status">
                        <LoaderCircle size={16} className="ai-chatbox-spinner" />
                        Thinking...
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>

            {error && (
                <p className="ai-chatbox-error" role="alert">
                    {error}
                </p>
            )}

            <form className="ai-chatbox-form" onSubmit={sendMessage}>
                <textarea
                    ref={composerRef}
                    aria-label="Message the AI assistant"
                    placeholder="Ask PulseWorks AI..."
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    maxLength={MAX_MESSAGE_LENGTH}
                    rows={2}
                    disabled={loading}
                />
                <button
                    type="submit"
                    aria-label="Send message"
                    disabled={loading || !message.trim()}
                >
                    {loading ? (
                        <LoaderCircle size={18} className="ai-chatbox-spinner" />
                    ) : (
                        <Send size={18} />
                    )}
                </button>
            </form>
            <div className="ai-chatbox-footer">
                <span>5 requests/min · 2,000 characters/message · up to 1,000 tokens/reply</span>
                <span>AI responses can be inaccurate. Verify important details.</span>
            </div>
        </section>
    );
}

export default AIChatbox;
