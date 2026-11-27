# Request Lab — REST API Testing Frontend

A Postman-inspired API workbench built with Next.js App Router, React, TypeScript, and Tailwind CSS. It sends real requests to the existing Fastify items API; response data is never mocked.

## Run locally

1. Make sure the Fastify backend is running at `http://localhost:5000`.
2. In a terminal, open this `frontend` folder and install dependencies:

   ```powershell
   npm install
   ```

3. Optionally copy `.env.example` to `.env.local` to configure the backend URL. The defaults already point to the existing API:

   ```env
   BACKEND_API_BASE_URL=http://localhost:5000/api/items
   NEXT_PUBLIC_BACKEND_API_BASE_URL=http://localhost:5000/api/items
   NEXT_PUBLIC_SOCKET_URL=http://localhost:5000
   ```

   Keep both values pointed at the same items endpoint. Restart Next.js after changing environment values.

4. Start the frontend:

   ```powershell
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000).

The REST workbench automatically connects to Socket.IO at `http://localhost:5000` and shows its live connection status. After a successful POST, PUT, PATCH, or DELETE, it broadcasts a small item-change event. The dedicated `/socket-io` page provides manual connect/disconnect controls, real message sending and receiving, and event history. Set `NEXT_PUBLIC_SOCKET_URL` in `.env.local` if the backend uses another origin.

## Backend integration

The request URL defaults to `http://localhost:5000/api/items`. Browser requests go through a same-origin Next.js proxy, which forwards the selected method, query parameters, headers, and JSON body to that exact Fastify endpoint. This avoids browser CORS restrictions without changing the backend.

Supported backend routes are exactly:

| Method | URL | Request body |
|---|---|---|
| GET | `http://localhost:5000/api/items` | None |
| GET | `http://localhost:5000/api/items/1` | None |
| POST | `http://localhost:5000/api/items` | `{"name":"Laptop","description":"Portable computer","status":"Active"}` |
| PUT | `http://localhost:5000/api/items/1` | All fields: `name`, `description`, `status` |
| PATCH | `http://localhost:5000/api/items/1` | One or more fields, e.g. `{"status":"Completed"}` |
| DELETE | `http://localhost:5000/api/items/1` | None |

Use the Params tab for query parameters such as `name=pen`, Headers to edit request headers, and Body for JSON. PUT must contain all editable fields. PATCH accepts a non-empty subset. The response section shows the backend status, request duration, and real response in Pretty or Raw view.

The frontend fetches and modifies records through the Fastify API, which persists them in the configured PostgreSQL `items` table. Socket.IO communicates directly with the same Fastify server for real-time item-change notifications and messages.

Restart the backend after changing its initial seed data.

Socket.IO message payloads are limited to 524,288 UTF-8 bytes. Exactly 512 KiB is accepted; larger payloads are rejected by the backend and reported on the Socket.IO page.
