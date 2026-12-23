
import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Send,
  Trash2,
  User,
  Sparkles,
  MessageCircle,
  Clock
} from "lucide-react";

const API_URL = "http://127.0.0.1:8001";

const initialMessage = {
  role: "assistant",
  text: "Hello! I'm your AIT Attendance AI Assistant. Ask me about students, attendance, or individual attendance reports.",
  time: new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit"
  })
};

const suggestedQuestions = [
  "How many students are registered?",
  "Show attendance summary",
  "How many students are absent?",
  "How many students are present?",
  "How many students are late?"
];

export default function AIChat({ token, onUnauthorized }) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([initialMessage]);
  const [loading, setLoading] = useState(false);

  const chatEndRef = useRef(null);

  // Automatically scroll to the latest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({
      behavior: "smooth"
    });
  }, [messages, loading]);

  async function sendMessage(e, selectedQuestion = null) {
    e?.preventDefault();

    const userQuestion = (selectedQuestion ?? question).trim();

    if (!userQuestion || loading) return;

    const currentTime = () =>
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
      });

    setMessages(previous => [
      ...previous,
      {
        role: "user",
        text: userQuestion,
        time: currentTime()
      }
    ]);

    setQuestion("");
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          question: userQuestion
        })
      });

      if (response.status === 401) {
        setMessages(previous => [
          ...previous,
          {
            role: "assistant",
            text: "Your login session has expired. Please sign in again.",
            time: currentTime()
          }
        ]);

        onUnauthorized?.();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to get AI response."
        );
      }

      setMessages(previous => [
        ...previous,
        {
          role: "assistant",
          text: data.answer,
          time: currentTime()
        }
      ]);

    } catch (error) {
      setMessages(previous => [
        ...previous,
        {
          role: "assistant",
          text: `Sorry, something went wrong: ${error.message}. Please check whether the backend is running.`,
          time: currentTime()
        }
      ]);
    } finally {
      setLoading(false);
    }
  }

  function clearChat() {
    if (loading) return;
    setMessages([initialMessage]);
    setQuestion("");
  }

  return (
    <div className="ai-chat-page">
      <div className="ai-chat-container">

        {/* Header */}
        <div className="ai-chat-header">
          <div className="ai-chat-profile">
            <div className="ai-chat-avatar">
              <Bot size={25} />
            </div>

            <div>
              <h2>AIT Attendance AI Assistant</h2>
              <p>
                <span className="ai-online-dot"></span>
                LangGraph Assistant · Connected to Attendance Database
              </p>
            </div>
          </div>

          <button
            className="ai-clear-button"
            onClick={clearChat}
            disabled={loading}
            title="Clear conversation"
          >
            <Trash2 size={16} />
            Clear Chat
          </button>
        </div>

        {/* Welcome section */}
        <div className="ai-welcome">
          <div className="ai-welcome-icon">
            <Sparkles size={22} />
          </div>

          <div>
            <h3>How can I help you today?</h3>
            <p>
              Ask questions about students, attendance records,
              and individual attendance percentages.
            </p>
          </div>
        </div>

        {/* Suggested questions */}
        <div className="ai-suggestions">
          <h4>
            <MessageCircle size={16} />
            Try asking
          </h4>

          <div className="ai-suggestion-list">
            {suggestedQuestions.map((item, index) => (
              <button
                key={index}
                className="ai-suggestion-button"
                onClick={() => sendMessage(null, item)}
                disabled={loading}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {/* Chat messages */}
        <div className="ai-chat-messages">
          {messages.map((message, index) => (
            <div
              key={index}
              className={`ai-message-row ${message.role}`}
            >
              <div className="ai-message-avatar">
                {message.role === "user" ? (
                  <User size={17} />
                ) : (
                  <Bot size={18} />
                )}
              </div>

              <div className="ai-message-content">
                <div className="ai-message-name">
                  {message.role === "user"
                    ? "You"
                    : "AIT Assistant"}
                </div>

                <div className="ai-message-bubble">
                  {message.text}
                </div>

                <div className="ai-message-time">
                  <Clock size={11} />
                  {message.time}
                </div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="ai-message-row assistant">
              <div className="ai-message-avatar">
                <Bot size={18} />
              </div>

              <div className="ai-message-content">
                <div className="ai-message-name">
                  AIT Assistant
                </div>

                <div className="ai-typing">
                  <span></span>
                  <span></span>
                  <span></span>
                  Thinking...
                </div>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Input */}
        <form
          className="ai-chat-input-area"
          onSubmit={e => sendMessage(e)}
        >
          <input
            value={question}
            onChange={e => setQuestion(e.target.value)}
            placeholder="Ask anything about student attendance..."
            disabled={loading}
          />

          <button
            type="submit"
            disabled={loading || !question.trim()}
          >
            <Send size={17} />
            {loading ? "Sending..." : "Send"}
          </button>
        </form>

        <p className="ai-chat-footer">
          <Sparkles size={13} />
          Powered by LangGraph · Student Attendance Intelligence
        </p>

      </div>
    </div>
  );
}
