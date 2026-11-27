import { NextRequest, NextResponse } from "next/server";

type RouteContext = {
  params: Promise<{ segments?: string[] }>;
};

const blockedHeaders = new Set([
  "accept-encoding",
  "connection",
  "content-length",
  "cookie",
  "host",
  "origin",
  "referer",
  "transfer-encoding",
]);

async function forwardRequest(request: NextRequest, context: RouteContext) {
  const { segments = [] } = await context.params;
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return NextResponse.json(
      { success: false, message: "Invalid item API path." },
      { status: 400 },
    );
  }

  const configuredBase =
    process.env.BACKEND_API_BASE_URL ?? "http://localhost:5000/api/items";
  let backendUrl: URL;

  try {
    backendUrl = new URL(configuredBase);
  } catch {
    return NextResponse.json(
      { success: false, message: "BACKEND_API_BASE_URL must be a valid URL." },
      { status: 500 },
    );
  }

  const basePath = backendUrl.pathname.replace(/\/+$/, "");
  const suffix = segments.map((segment) => encodeURIComponent(segment)).join("/");
  backendUrl.pathname = suffix ? `${basePath}/${suffix}` : basePath;
  backendUrl.search = request.nextUrl.search;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!blockedHeaders.has(key.toLowerCase()) && !key.toLowerCase().startsWith("x-forwarded-")) {
      headers.set(key, value);
    }
  });

  try {
    const backendResponse = await fetch(backendUrl, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD"
        ? undefined
        : await request.text(),
      cache: "no-store",
      redirect: "manual",
    });

    const responseHeaders = new Headers();
    const contentType = backendResponse.headers.get("content-type");
    if (contentType) responseHeaders.set("content-type", contentType);

    return new NextResponse(backendResponse.body, {
      status: backendResponse.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Could not reach the Fastify backend. Make sure it is running on port 5000.",
      },
      { status: 502 },
    );
  }
}

export const GET = forwardRequest;
export const POST = forwardRequest;
export const PUT = forwardRequest;
export const PATCH = forwardRequest;
export const DELETE = forwardRequest;
