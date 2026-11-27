"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

const SOCKET_SERVER_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:5000";
const MAX_SOCKET_MESSAGE_BYTES = 524288;
const MAX_EVENT_HISTORY = 40;

type ConnectionStatus = "connected" | "connecting" | "disconnected";
type SocketEventEntry = {
  id: number;
  event: string;
  detail: string;
  time: number;
  bytes?: number;
};
type IncomingMessage = {
  message: string;
  room: string;
  senderId: string;
  timestamp: string;
  bytes: number;
};
type SendMessageAck = {
  success?: boolean;
  code?: string;
  message?: string;
};

function isIncomingMessage(value: unknown): value is IncomingMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof value.message === "string" &&
    "room" in value &&
    typeof value.room === "string" &&
    "senderId" in value &&
    typeof value.senderId === "string" &&
    "timestamp" in value &&
    typeof value.timestamp === "string" &&
    "bytes" in value &&
    typeof value.bytes === "number"
  );
}

function getErrorMessage(value: unknown) {
  if (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof value.message === "string"
  ) {
    return value.message;
  }
  return "The backend rejected the Socket.IO event.";
}

export default function SocketIoConsole() {
  const socketRef = useRef<Socket | null>(null);
  const eventSequence = useRef(0);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState<SocketEventEntry[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const messageBytes = useMemo(
    () => new TextEncoder().encode(message).byteLength,
    [message],
  );

  function recordEvent(event: string, detail: string, bytes?: number) {
    const entry: SocketEventEntry = {
      id: eventSequence.current++,
      event,
      detail,
      time: Date.now(),
      bytes,
    };
    setHistory((current) => [entry, ...current].slice(0, MAX_EVENT_HISTORY));
  }

  useEffect(() => () => {
    const socket = socketRef.current;
    socket?.removeAllListeners();
    socket?.disconnect();
    socketRef.current = null;
  }, []);

  function connectSocket() {
    let socket = socketRef.current;
    if (socket?.connected || status === "connecting") {
      return;
    }

    if (!socket) {
      socket = io(SOCKET_SERVER_URL, { autoConnect: false });
      socketRef.current = socket;
      socket.on("connect", () => {
        setStatus("connected");
        setError("");
        recordEvent("connection", `Connected to ${SOCKET_SERVER_URL}`);
      });
      socket.on("disconnect", (reason: string) => {
        setStatus("disconnected");
        const detail = `Disconnected (${reason}).`;
        setError(
          reason === "io client disconnect"
            ? ""
            : `${detail} Reconnecting may be required.`,
        );
        recordEvent("disconnect", detail);
      });
      socket.on("connect_error", (connectionError: Error) => {
        setStatus("disconnected");
        const detail = `Could not connect to ${SOCKET_SERVER_URL}: ${connectionError.message}`;
        setError(`${detail}. Check that the backend is running on port 5000.`);
        recordEvent("connection_error", detail);
      });
      socket.on("receive_message", (incoming: unknown) => {
        if (!isIncomingMessage(incoming)) {
          return;
        }
        recordEvent(
          "receive_message",
          `From ${incoming.senderId} in ${incoming.room}:\n${incoming.message}`,
          incoming.bytes,
        );
      });
      socket.on("message_error", (socketError: unknown) => {
        const detail = getErrorMessage(socketError);
        setError(detail);
        recordEvent("message_error", detail);
      });
    }

    setError("");
    setStatus("connecting");
    recordEvent("connection", `Connecting to ${SOCKET_SERVER_URL}`);
    socket.connect();
  }

  function disconnectSocket() {
    if (!socketRef.current) {
      setStatus("disconnected");
      recordEvent("disconnect", "Socket.IO is disconnected.");
      return;
    }
    socketRef.current.disconnect();
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (message.length === 0) {
      setError("Enter a message before sending.");
      return;
    }

    const bytes = new TextEncoder().encode(message).byteLength;
    if (bytes > MAX_SOCKET_MESSAGE_BYTES) {
      const warning =
        `Message is ${bytes.toLocaleString()} UTF-8 bytes. ` +
        "The maximum is 524,288 bytes (512 KiB).";
      setError(warning);
      recordEvent("validation_error", warning, bytes);
      return;
    }

    const socket = socketRef.current;
    if (!socket?.connected) {
      const warning = "Connect to the Socket.IO server before sending a message.";
      setError(warning);
      recordEvent("send_error", warning);
      return;
    }

    socket.timeout(5000).emit(
      "send_message",
      { room: "items", message },
      (timeoutError: Error | null, result?: SendMessageAck) => {
        if (timeoutError) {
          const warning = "The backend did not acknowledge the Socket.IO message.";
          setError(warning);
          recordEvent("send_error", warning, bytes);
          return;
        }
        if (!result?.success) {
          const warning = result?.message ?? "The backend rejected the message.";
          setError(warning);
          recordEvent(result?.code ?? "send_error", warning, bytes);
          return;
        }

        setError("");
        recordEvent("send_message", message, bytes);
        setMessage("");
      },
    );
  }

  const statusLabel = status[0].toUpperCase() + status.slice(1);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M5 7h14M5 12h9M5 17h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <circle cx="18" cy="17" r="3" stroke="currentColor" strokeWidth="2" />
            </svg>
          </div>
          <div>
            <div className="brand-name">request lab</div>
            <div className="brand-caption">API workspace</div>
          </div>
        </div>

        <div className="nav-label">Workspace</div>
        <nav aria-label="Main navigation" className="nav-list">
          <Link
            className="nav-item"
            href="/"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span aria-hidden="true" className="nav-icon">↗</span>
            <span>New Request</span>
          </Link>
          <Link
            aria-current="page"
            className="nav-item active"
            href="/socket-io"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span aria-hidden="true" className="nav-icon">⌁</span>
            <span>Socket.IO</span>
          </Link>
        </nav>

        <div className="sidebar-divider" />
        <div aria-live="polite" className="backend-status">
          <span className={`status-dot realtime-${status}`} />
          <div>
            <strong>Socket.IO {statusLabel}</strong>
            <span>{SOCKET_SERVER_URL}</span>
          </div>
        </div>
      </aside>

      {mobileMenuOpen && (
        <button
          aria-label="Close navigation"
          className="mobile-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          type="button"
        />
      )}

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              aria-label="Open navigation"
              className="mobile-menu-button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              type="button"
            >
              ☰
            </button>
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="breadcrumb-current">Socket.IO</span>
          </div>
          <div className="topbar-right">
            <div className="environment-pill"><span className="status-dot" /> Local</div>
            <div className="user-avatar">RL</div>
          </div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div>
              <div className="section-eyebrow">REAL-TIME · SOCKET.IO</div>
              <h1>Socket.IO</h1>
              <p className="page-description">
                Connect to the Fastify backend and exchange real-time messages.
              </p>
            </div>
          </div>

          <section aria-label="Socket.IO connection" className="workspace-card socket-connection-card">
            <div>
              <div className="socket-card-label">Connection status</div>
              <div aria-live="polite" className={`socket-status socket-status-${status}`}>
                <span className={`status-dot realtime-${status}`} />
                {statusLabel}
              </div>
            </div>
            <div className="socket-controls">
              <button
                className="new-request-button"
                disabled={status === "connected" || status === "connecting"}
                onClick={connectSocket}
                type="button"
              >
                Connect
              </button>
              <button
                className="socket-disconnect-button"
                disabled={status === "disconnected"}
                onClick={disconnectSocket}
                type="button"
              >
                Disconnect
              </button>
            </div>
          </section>

          {error && (
            <div aria-live="assertive" className="realtime-notice error" role="alert">
              {error}
            </div>
          )}

          <div className="socket-grid">
            <section aria-label="Message communication" className="workspace-card">
              <div className="request-titlebar">
                <div className="request-title">
                  <span style={{ color: "var(--orange-ink)" }}>⌁</span>
                  <span>Messages</span>
                  <span className="collection-tag">items room</span>
                </div>
              </div>
              <form className="socket-message-form" onSubmit={sendMessage}>
                <label className="panel-heading" htmlFor="socket-message">
                  Message
                  <span className="panel-hint">Delivered with send_message</span>
                </label>
                <textarea
                  className="socket-message-input"
                  id="socket-message"
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Type a message for connected Socket.IO clients…"
                  value={message}
                />
                <div className="socket-message-footer">
                  <span className={messageBytes > MAX_SOCKET_MESSAGE_BYTES ? "socket-size-warning" : "panel-hint"}>
                    {messageBytes.toLocaleString()} / 524,288 UTF-8 bytes
                  </span>
                  <button
                    className="send-button socket-send-button"
                    disabled={status !== "connected"}
                    type="submit"
                  >
                    Send Message
                  </button>
                </div>
                {messageBytes > MAX_SOCKET_MESSAGE_BYTES && (
                  <p className="socket-size-warning" role="alert">
                    This message exceeds the 512 KiB limit and cannot be sent.
                  </p>
                )}
              </form>
            </section>

            <section aria-label="Socket.IO event history" className="workspace-card">
              <div className="request-titlebar">
                <div className="request-title">
                  <span>Event history</span>
                  <span className="collection-tag">{history.length}</span>
                </div>
                <button
                  className="socket-clear-button"
                  disabled={history.length === 0}
                  onClick={() => setHistory([])}
                  type="button"
                >
                  Clear
                </button>
              </div>
              <div aria-live="polite" className="socket-event-list">
                {history.length === 0 ? (
                  <div className="socket-event-empty">
                    Connection and message events will appear here.
                  </div>
                ) : history.map((entry) => (
                  <article className="socket-event" key={entry.id}>
                    <div className="socket-event-heading">
                      <strong>{entry.event}</strong>
                      <time>{new Date(entry.time).toLocaleTimeString()}</time>
                    </div>
                    <pre className="socket-event-detail">{entry.detail}</pre>
                    {entry.bytes !== undefined && (
                      <span className="socket-event-size">
                        {entry.bytes.toLocaleString()} UTF-8 bytes
                      </span>
                    )}
                  </article>
                ))}
              </div>
            </section>
          </div>
          <p className="workspace-note">
            Socket.IO uses the Fastify server at {SOCKET_SERVER_URL}; messages are limited to 524,288 UTF-8 bytes.
          </p>
        </div>
      </main>
    </div>
  );
}
