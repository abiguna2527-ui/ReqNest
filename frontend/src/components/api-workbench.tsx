"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

const DEFAULT_API_URL =
  process.env.NEXT_PUBLIC_BACKEND_API_BASE_URL ?? "http://localhost:5000/api/items";
const SOCKET_SERVER_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:5000";
const MAX_SOCKET_MESSAGE_BYTES = 524288;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type HttpMethod = (typeof METHODS)[number];
type MutationMethod = Exclude<HttpMethod, "GET">;
type RequestTab = "Params" | "Headers" | "Body";
type ResponseView = "Pretty" | "Raw";
type KeyValue = { id: number; key: string; value: string };
type RequestRecord = {
  method: HttpMethod;
  url: string;
  status: number;
  duration: number;
};
type ResponseDetails = {
  status: number;
  statusText: string;
  duration: number;
  body: string;
};
type RequestNotice = {
  type: "success" | "error";
  message: string;
};
type RealtimeStatus = "connecting" | "connected" | "disconnected";
type IncomingSocketMessage = {
  message: string;
  room: string;
  senderId: string;
  timestamp: string;
};

function getApiMessage(payload: unknown) {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "message" in payload &&
    typeof payload.message === "string"
  ) {
    return payload.message;
  }
  return undefined;
}

function getItemId(payload: unknown): number | null {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("data" in payload) ||
    typeof payload.data !== "object" ||
    payload.data === null ||
    !("id" in payload.data) ||
    typeof payload.data.id !== "number" ||
    !Number.isInteger(payload.data.id)
  ) {
    return null;
  }
  return payload.data.id;
}

function isIncomingSocketMessage(value: unknown): value is IncomingSocketMessage {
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
    typeof value.timestamp === "string"
  );
}

const sampleBody = {
  name: "Review project brief",
  description: "Confirm the goals and requirements",
  status: "Active",
};

function makeRow(key = "", value = ""): KeyValue {
  return { id: Math.random(), key, value };
}

function methodColor(method: HttpMethod) {
  const colors: Record<HttpMethod, string> = {
    GET: "#2563eb",
    POST: "#15803d",
    PUT: "#a16207",
    PATCH: "#7e22ce",
    DELETE: "#b4233c",
  };
  return colors[method];
}

export default function ApiWorkbench() {
  const socketRef = useRef<Socket | null>(null);
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [url, setUrl] = useState(DEFAULT_API_URL);
  const [params, setParams] = useState<KeyValue[]>([]);
  const [headers, setHeaders] = useState<KeyValue[]>([
    makeRow("Content-Type", "application/json"),
  ]);
  const [body, setBody] = useState(JSON.stringify(sampleBody, null, 2));
  const [requestTab, setRequestTab] = useState<RequestTab>("Params");
  const [responseView, setResponseView] = useState<ResponseView>("Pretty");
  const [response, setResponse] = useState<ResponseDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [requestNotice, setRequestNotice] = useState<RequestNotice | null>(null);
  const [history, setHistory] = useState<RequestRecord[]>([]);
  const [activeNav, setActiveNav] = useState("New Request");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>("connecting");
  const [realtimeError, setRealtimeError] = useState("");
  const [realtimeActivity, setRealtimeActivity] = useState("");

  useEffect(() => {
    const socket = io(SOCKET_SERVER_URL);
    socketRef.current = socket;

    socket.on("connect", () => {
      setRealtimeStatus("connected");
      setRealtimeError("");
    });
    socket.on("disconnect", (reason) => {
      setRealtimeStatus("disconnected");
      if (reason !== "io client disconnect") {
        setRealtimeError(`Live item updates disconnected (${reason}). Reconnecting…`);
      }
    });
    socket.on("connect_error", (error: Error) => {
      setRealtimeStatus("disconnected");
      setRealtimeError(
        `Live item updates are unavailable at ${SOCKET_SERVER_URL}: ${error.message}. Check that the backend is running on port 5000.`,
      );
    });
    socket.on("receive_message", (incoming: unknown) => {
      if (!isIncomingSocketMessage(incoming) || incoming.room !== "items") {
        return;
      }
      setRealtimeActivity(incoming.message);
    });
    socket.on("message_error", (error: { code?: string; message?: string }) => {
      setRealtimeError(
        error.code === "MESSAGE_TOO_LARGE"
          ? `Live update rejected: ${error.message ?? "Socket.IO messages may not exceed 524,288 UTF-8 bytes."}`
          : error.message ?? "The backend rejected a live update.",
      );
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const responseBody = useMemo(() => {
    if (!response) return "";
    if (responseView === "Raw") return response.body;

    try {
      return JSON.stringify(JSON.parse(response.body), null, 2);
    } catch {
      return response.body;
    }
  }, [response, responseView]);

  function updateUrl(value: string) {
    setUrl(value);
    try {
      const parsed = new URL(value);
      setParams(
        Array.from(parsed.searchParams.entries()).map(([key, paramValue]) =>
          makeRow(key, paramValue),
        ),
      );
    } catch {
      // Keep the text editable while the URL is incomplete.
    }
  }

  function updateRows(
    setter: (rows: KeyValue[]) => void,
    rows: KeyValue[],
    id: number,
    field: "key" | "value",
    value: string,
  ) {
    setter(rows.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  }

  function publishRealtimeChange(action: MutationMethod, payload: unknown) {
    const socket = socketRef.current;
    if (!socket?.connected) {
      setRealtimeError("The REST change succeeded, but live item updates are disconnected.");
      return;
    }

    const itemId = getItemId(payload);
    const message = itemId === null
      ? `${action} changed an item.`
      : `${action} changed item #${itemId}.`;
    const messageBytes = new TextEncoder().encode(message).byteLength;
    if (messageBytes > MAX_SOCKET_MESSAGE_BYTES) {
      setRealtimeError("Live update exceeds the 524,288-byte (512 KiB) Socket.IO limit.");
      return;
    }

    socket.timeout(5000).emit(
      "send_message",
      { room: "items", message },
      (error: Error | null, result: { success?: boolean; message?: string }) => {
        if (error) {
          setRealtimeError("The REST change succeeded, but the live update was not acknowledged.");
          return;
        }
        if (!result?.success) {
          setRealtimeError(result?.message ?? "The backend rejected the live update.");
          return;
        }
        setRealtimeError("");
      },
    );
  }

  function buildProxyUrl(requestUrl: URL) {
    const configuredBase = new URL(DEFAULT_API_URL);
    const basePath = configuredBase.pathname.replace(/\/+$/, "");

    if (
      requestUrl.origin !== configuredBase.origin ||
      (requestUrl.pathname !== basePath && !requestUrl.pathname.startsWith(`${basePath}/`))
    ) {
      throw new Error(
        `Use the configured items API URL: ${configuredBase.origin}${basePath}`,
      );
    }

    const pathSuffix = requestUrl.pathname.slice(basePath.length);
    return `/api/proxy${pathSuffix}${requestUrl.search}`;
  }

  async function sendRequest(event?: FormEvent) {
    event?.preventDefault();
    setErrorMessage("");
    setRequestNotice(null);

    let requestUrl: URL;
    try {
      requestUrl = new URL(url);
      requestUrl.search = "";
      params.forEach((param) => {
        if (param.key.trim()) {
          requestUrl.searchParams.set(param.key.trim(), param.value);
        }
      });
    } catch {
      setErrorMessage("Enter a valid absolute URL, such as http://localhost:5000/api/items.");
      return;
    }

    let proxyUrl: string;
    try {
      proxyUrl = buildProxyUrl(requestUrl);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The API URL is not supported.");
      return;
    }

    const requestHeaders = new Headers();
    headers.forEach(({ key, value }) => {
      if (key.trim() && key.trim().toLowerCase() !== "content-type") {
        requestHeaders.set(key.trim(), value);
      }
    });
    requestHeaders.set("Accept", "application/json");

    let parsedBody: unknown;
    if (method === "POST" || method === "PUT" || method === "PATCH") {
      try {
        parsedBody = JSON.parse(body);
        if (typeof parsedBody !== "object" || parsedBody === null || Array.isArray(parsedBody)) {
          throw new Error("The JSON body must be an object.");
        }
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? `Invalid JSON body: ${error.message}` : "Invalid JSON body.",
        );
        setRequestTab("Body");
        return;
      }
      requestHeaders.set("Content-Type", "application/json");
    }

    setLoading(true);
    const startedAt = performance.now();

    try {
      const result = await fetch(proxyUrl, {
        method,
        headers: requestHeaders,
        body: parsedBody === undefined ? undefined : JSON.stringify(parsedBody),
        cache: "no-store",
      });
      const payload: unknown = await result.json();
      const responseText = JSON.stringify(payload, null, 2);
      const duration = Math.round(performance.now() - startedAt);

      setResponse({
        status: result.status,
        statusText: result.statusText,
        duration,
        body: responseText,
      });
      setRequestNotice({
        type: result.ok ? "success" : "error",
        message:
          getApiMessage(payload) ??
          (result.ok
            ? `${method} request completed successfully.`
            : `${method} request failed with status ${result.status}.`),
      });
      setHistory((previous) => [
        {
          method,
          url: `${requestUrl.origin}${requestUrl.pathname}${requestUrl.search}`,
          status: result.status,
          duration,
        },
        ...previous,
      ].slice(0, 12));
      if (result.ok && method !== "GET") {
        publishRealtimeChange(method, payload);
      }
      setActiveNav("New Request");
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : "The request could not be completed. Check your connection and backend.";
      setErrorMessage(message);
      setRequestNotice({ type: "error", message });
    } finally {
      setLoading(false);
    }
  }

  async function copyResponse() {
    if (!response) return;
    try {
      await navigator.clipboard.writeText(response.body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setErrorMessage("Could not copy the response. Check clipboard permissions.");
    }
  }

  function loadHistory(record: RequestRecord) {
    setMethod(record.method);
    updateUrl(record.url);
    setActiveNav("New Request");
  }

  const navItems: { name: string; icon: string; href?: string }[] = [
    { name: "Dashboard", icon: "⌂" },
    { name: "Collections", icon: "▤" },
    { name: "New Request", icon: "↗" },
    { name: "Socket.IO", icon: "⌁", href: "/socket-io" },
    { name: "History", icon: "◷" },
  ];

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
        <nav className="nav-list" aria-label="Main navigation">
          {navItems.map((item) => item.href ? (
            <Link
              aria-current={activeNav === item.name ? "page" : undefined}
              className={`nav-item ${activeNav === item.name ? "active" : ""}`}
              href={item.href}
              key={item.name}
              onClick={() => setMobileMenuOpen(false)}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.name}</span>
            </Link>
          ) : (
            <button
              className={`nav-item ${activeNav === item.name ? "active" : ""}`}
              key={item.name}
              onClick={() => {
                setActiveNav(item.name);
                if (item.name === "New Request") {
                  setMethod("GET");
                  setUrl(DEFAULT_API_URL);
                }
                setMobileMenuOpen(false);
              }}
              type="button"
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.name}</span>
              {item.name === "History" && history.length > 0 && (
                <span className="tab-count">{history.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-divider" />
        <div className="collection-heading">
          <span className="nav-label" style={{ padding: 0, margin: 0 }}>Collections</span>
          <button
            aria-label="New request"
            className="collection-add"
            onClick={() => {
              setActiveNav("New Request");
              setMethod("GET");
              setUrl(DEFAULT_API_URL);
            }}
            type="button"
          >
            +
          </button>
        </div>
        <button
          className="collection-card"
          onClick={() => setActiveNav("Collections")}
          type="button"
        >
          <span className="collection-card-title"><span style={{ color: "var(--orange-ink)" }}>▱</span> Items API</span>
          <span className="collection-card-subtitle">5 requests · Local</span>
        </button>

        <div className="sidebar-spacer" />
        <div aria-live="polite" className="backend-status">
          <span className={`status-dot realtime-${realtimeStatus}`} />
          <div>
            <strong>
              {realtimeStatus === "connected"
                ? "Live updates connected"
                : realtimeStatus === "connecting"
                  ? "Connecting to live updates…"
                  : "Live updates disconnected"}
            </strong>
            <span>Socket.IO · localhost:5000</span>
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
            <span className="breadcrumb-current">{activeNav}</span>
          </div>
          <div className="topbar-right">
            <div className="environment-pill"><span className="status-dot" /> Local</div>
            <div className="user-avatar">RL</div>
          </div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div>
              <div className="section-eyebrow">ITEMS API · LOCAL ENVIRONMENT</div>
              <h1>{activeNav === "History" ? "Request history" : activeNav === "Collections" ? "Collections" : activeNav === "Dashboard" ? "API workspace" : "API Requests"}</h1>
              <p className="page-description">
                {activeNav === "History"
                  ? "Your recent requests from this session."
                  : "Build, send, and inspect requests to your Fastify backend."}
              </p>
            </div>
            <div className="page-heading-actions">
              <button
                className="new-request-button"
                onClick={() => {
                  setMethod("GET");
                  setUrl(DEFAULT_API_URL);
                  setActiveNav("New Request");
                }}
                type="button"
              >
                <span>＋</span> New request
              </button>
            </div>
          </div>
          {realtimeError && (
            <div aria-live="assertive" className="realtime-notice error" role="alert">
              {realtimeError}
            </div>
          )}
          {realtimeActivity && (
            <div aria-live="polite" className="realtime-notice" role="status">
              Live item update: {realtimeActivity}
            </div>
          )}

          <section aria-label="Request builder" className="workspace-card">
            <div className="request-titlebar">
              <div className="request-title">
                <span style={{ color: "var(--orange-ink)" }}>▱</span>
                <span>Items API</span>
                <span className="collection-tag">Request</span>
              </div>
              <div className="request-actions">
                <button aria-label="Save request" className="icon-button" title="Save request" type="button">♡</button>
                <button aria-label="More options" className="icon-button" title="More options" type="button">···</button>
              </div>
            </div>

            <form onSubmit={sendRequest}>
              <div className="request-row">
                <select
                  aria-label="HTTP method"
                  className="method-select"
                  data-method={method}
                  onChange={(event) => setMethod(event.target.value as HttpMethod)}
                  value={method}
                >
                  {METHODS.map((httpMethod) => <option key={httpMethod}>{httpMethod}</option>)}
                </select>
                <input
                  aria-label="API URL"
                  className="url-field"
                  onChange={(event) => updateUrl(event.target.value)}
                  placeholder="http://localhost:5000/api/items"
                  spellCheck={false}
                  value={url}
                />
                <button className="send-button" disabled={loading} type="submit">
                  {loading ? <><span className="spinner" /> Sending</> : <>Send <span aria-hidden="true">➤</span></>}
                </button>
              </div>

              <div aria-label="Request options" className="request-tabs" role="tablist">
                {(["Params", "Headers", "Body"] as const).map((tab) => tab === "Body" ? (
                  <span className="request-body-tab-group" key={tab}>
                    <button
                      aria-selected={requestTab === "Body"}
                      className={`tab-button ${requestTab === "Body" ? "selected" : ""}`}
                      onClick={() => setRequestTab("Body")}
                      role="tab"
                      type="button"
                    >
                      Body
                    </button>
                    <button
                      aria-label="JSON request body format"
                      aria-pressed={requestTab === "Body"}
                      className="tab-count body-format-button"
                      onClick={() => setRequestTab("Body")}
                      type="button"
                    >
                      JSON
                    </button>
                  </span>
                ) : (
                  <button
                    aria-selected={requestTab === tab}
                    className={`tab-button ${requestTab === tab ? "selected" : ""}`}
                    key={tab}
                    onClick={() => setRequestTab(tab)}
                    role="tab"
                    type="button"
                  >
                    {tab}
                    {tab === "Headers" && <span className="tab-count">{headers.filter((header) => header.key).length}</span>}
                    {tab === "Params" && <span className="tab-count">{params.filter((param) => param.key).length}</span>}
                  </button>
                ))}
              </div>

              <div className="request-panel">
                {requestTab === "Params" && (
                  <>
                    <div className="panel-heading">
                      <span>Query parameters</span>
                      <span className="panel-hint">Appended to the request URL</span>
                    </div>
                    {params.length === 0 ? (
                      <div className="empty-tab-hint">No query parameters. Add one to filter items, for example name=pen.</div>
                    ) : params.map((param) => (
                      <div className="key-value-row" key={param.id}>
                        <input
                          aria-label="Parameter key"
                          className="key-input"
                          onChange={(event) => updateRows(setParams, params, param.id, "key", event.target.value)}
                          placeholder="Key"
                          value={param.key}
                        />
                        <input
                          aria-label="Parameter value"
                          className="value-input"
                          onChange={(event) => updateRows(setParams, params, param.id, "value", event.target.value)}
                          placeholder="Value"
                          value={param.value}
                        />
                        <button aria-label="Remove parameter" className="remove-row" onClick={() => setParams(params.filter((row) => row.id !== param.id))} type="button">×</button>
                      </div>
                    ))}
                    <button className="add-row-button" onClick={() => setParams([...params, makeRow()])} type="button">＋ Add parameter</button>
                  </>
                )}

                {requestTab === "Headers" && (
                  <>
                    <div className="panel-heading">
                      <span>Request headers</span>
                      <span className="panel-hint">Headers are sent to the backend</span>
                    </div>
                    {headers.map((header) => (
                      <div className="key-value-row" key={header.id}>
                        <input
                          aria-label="Header key"
                          className="key-input"
                          onChange={(event) => updateRows(setHeaders, headers, header.id, "key", event.target.value)}
                          placeholder="Header"
                          value={header.key}
                        />
                        <input
                          aria-label="Header value"
                          className="value-input"
                          onChange={(event) => updateRows(setHeaders, headers, header.id, "value", event.target.value)}
                          placeholder="Value"
                          value={header.value}
                        />
                        <button aria-label="Remove header" className="remove-row" onClick={() => setHeaders(headers.filter((row) => row.id !== header.id))} type="button">×</button>
                      </div>
                    ))}
                    <button className="add-row-button" onClick={() => setHeaders([...headers, makeRow()])} type="button">＋ Add header</button>
                  </>
                )}

                {requestTab === "Body" && (
                  <>
                    <div className="panel-heading">
                      <span>Request body</span>
                      <span className="panel-hint">Required for POST and PUT · partial fields for PATCH</span>
                    </div>
                    <textarea
                      aria-label="JSON request body"
                      className="body-editor"
                      onChange={(event) => setBody(event.target.value)}
                      spellCheck={false}
                      value={body}
                    />
                  </>
                )}
              </div>
            </form>

            <div className="request-footer">
              <span>Backend endpoint</span>
              <span className="footer-endpoint">{url || DEFAULT_API_URL}</span>
            </div>
            {(errorMessage || requestNotice) && (
              <div
                aria-live="polite"
                className={requestNotice?.type === "success" && !errorMessage ? "success-banner" : "error-banner"}
                role={requestNotice?.type === "success" && !errorMessage ? "status" : "alert"}
              >
                <span>{requestNotice?.type === "success" && !errorMessage ? "✓" : "!"}</span>
                <span>{errorMessage || requestNotice?.message}</span>
              </div>
            )}
          </section>

          {activeNav === "History" && (
            <section aria-label="Recent requests" className="workspace-card" style={{ marginTop: 16 }}>
              <div className="request-titlebar"><div className="request-title">Recent requests <span className="collection-tag">This session</span></div></div>
              {history.length === 0 ? (
                <div className="response-empty">
                  <div className="response-empty-icon">◷</div>
                  <strong>No requests yet</strong>
                  <span>Requests you send will appear here.</span>
                </div>
              ) : (
                <div className="history-list">
                  {history.map((record, index) => (
                    <button className="history-row" key={`${record.url}-${index}`} onClick={() => loadHistory(record)} type="button">
                      <span className="history-method" style={{ color: methodColor(record.method) }}>{record.method}</span>
                      <span className="history-url">{record.url}</span>
                      <span className="history-status">{record.status} · {record.duration} ms</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          <section aria-label="API response" className="response-section">
            <div className="response-heading">
              <h2>Response</h2>
              <div className="response-meta">
                {response ? (
                  <>
                    <span className="meta-item">
                      Status <strong style={{ color: response.status >= 400 ? "var(--red)" : "var(--green)" }}>
                        {response.status} {response.statusText}
                      </strong>
                    </span>
                    <span className="meta-item">◷ {response.duration} ms</span>
                  </>
                ) : <span>Waiting for a request</span>}
              </div>
            </div>

            <div className="response-card">
              <div className="response-toolbar">
                <div className="response-toolbar-left">
                  <button className="tab-button selected" type="button">Body</button>
                  <button
                    aria-pressed={responseView === "Pretty"}
                    className={`response-format ${responseView === "Pretty" ? "selected" : ""}`}
                    onClick={() => setResponseView("Pretty")}
                    type="button"
                  >
                    JSON
                  </button>
                </div>
                <div className="response-toolbar-right">
                  <button
                    aria-pressed={responseView === "Pretty"}
                    className={`response-format ${responseView === "Pretty" ? "selected" : ""}`}
                    onClick={() => setResponseView("Pretty")}
                    type="button"
                  >
                    Pretty
                  </button>
                  <button
                    aria-pressed={responseView === "Raw"}
                    className={`response-format ${responseView === "Raw" ? "selected" : ""}`}
                    onClick={() => setResponseView("Raw")}
                    type="button"
                  >
                    Raw
                  </button>
                  <button className="copy-button" disabled={!response} onClick={copyResponse} type="button">
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              {loading ? (
                <div className="response-empty">
                  <span className="spinner" />
                  <strong style={{ marginTop: 13 }}>Sending request</strong>
                  <span>Waiting for the Fastify API response…</span>
                </div>
              ) : response ? (
                <pre className="response-code">{responseBody || "(empty response)"}</pre>
              ) : (
                <div className="response-empty">
                  <div className="response-empty-icon">⌁</div>
                  <strong>Your response will appear here</strong>
                  <span>Configure a request above and click Send to get started.</span>
                </div>
              )}
            </div>
          </section>

          <div className="workspace-note">
            Requests are sent to the configured Fastify backend. Response data is never mocked.
          </div>
        </div>
      </main>
    </div>
  );
}
