# REST API Practice Backend

A small REST API built with Node.js, JavaScript (CommonJS), and Fastify. It is designed for practicing HTTP methods in Postman.

## Requirements

- Node.js 20 or newer
- npm

## Start the server

From this project folder, run:

```powershell
npm install
npm start
```

In a second terminal, start the Next.js frontend:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open `http://localhost:3000` for the REST workbench. Open `http://localhost:3000/socket-io` for the Socket.IO connection and messaging page.

The server reads its port and PostgreSQL connection settings from `.env`. Configure `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` for your existing database, then run `npm start`.

```text
Base URL: http://localhost:5000
Health check: GET http://localhost:5000/health
```

The API reads and writes the PostgreSQL `items` table. On startup, the backend checks the existing schema before seeding data. If `items` does not exist and `items_api` has the required `id`, `name`, `description`, and `status` columns, it renames `items_api` to `items` without copying or deleting records. If no compatible table exists, it creates `items`; an incompatible `items_api` table is left untouched. Existing extra columns are preserved. A legacy `"inStock"` column is renamed and converted to `status` (`true` becomes `Active`, `false` becomes `Inactive`). The migration runs before seed data and API requests.

The backend runs Socket.IO on the same Fastify HTTP server at `http://localhost:5000`. The Next.js workbench connects to it for live item updates, and the dedicated `/socket-io` page provides connection controls, messaging, and event history.

## Item fields

Every item has an `id` assigned by the API, plus:

| Field | Type | Rules |
|---|---|---|
| `name` | string | Required for POST/PUT; cannot be empty |
| `description` | string | Required for POST/PUT |
| `status` | string | Required for POST/PUT (for example, `Active`, `Pending`, or `Completed`) |

Unknown fields are rejected. PATCH needs at least one editable field.

## Endpoints

| Method | URL | Purpose | Success status |
|---|---|---|---|
| GET | `http://localhost:5000/api/items` | Get all items | 200 |
| GET | `http://localhost:5000/api/items?name=pen` | Filter items by name | 200 |
| GET | `http://localhost:5000/api/items/1` | Get an item by ID | 200 |
| POST | `http://localhost:5000/api/items` | Create an item | 201 |
| PUT | `http://localhost:5000/api/items/1` | Replace all editable fields | 200 |
| PATCH | `http://localhost:5000/api/items/1` | Change one or more fields | 200 |
| DELETE | `http://localhost:5000/api/items/1` | Delete an item | 200 |

## Socket.IO messages

The Socket.IO server shares the backend's port `5000`; it allows frontend origins `http://localhost:3000` and `http://127.0.0.1:3000`. Set `FRONTEND_ORIGIN` to allow another frontend origin.

The workbench maintains a Socket.IO connection, joins the `items` room, and publishes a small event through `send_message` after a successful REST mutation. The `/socket-io` page connects to the same backend and sends messages through `send_message`; connected clients receive them through `receive_message`. `connection` and `disconnect` are handled and logged by the backend.

Messages are limited to 524,288 UTF-8 bytes. Exactly 512 KiB is accepted; larger messages receive a `MESSAGE_TOO_LARGE` error and are not broadcast. The limit is checked in the Socket.IO event handler; the transport cap also safely bounds incoming packets. The messaging page shows a byte counter, oversized-message warning, connection state, and event history.

When `items` is empty, the backend inserts these five sample items once:

| ID | Name | Description | Status |
|---:|---|---|---|
| assigned | Notebook | A lined notebook for notes and ideas | Active |
| assigned | Pen | A reliable pen for everyday writing | Active |
| assigned | Laptop | A portable computer for work and study | Active |
| assigned | Mouse | An ergonomic mouse for desktop navigation | Active |
| assigned | Keyboard | A full-size keyboard for comfortable typing | Active |

The seed data is inserted only when the table is empty. Restarting the backend does not overwrite existing records.
An unknown item ID returns `404`. Invalid request bodies or IDs return `400`; unknown routes return `404`.

## Practice in Postman

For each request, create a new request and select the HTTP method from the method dropdown.

### GET — retrieve data

- All items: `http://localhost:5000/api/items`
- One item: `http://localhost:5000/api/items/1`
- Optional filter: select the **Params** tab and add key `name`, value `pen`. Postman sends `?name=pen`.
- GET requests do not need a body.

### POST — create an item

URL: `http://localhost:5000/api/items`

In **Body**, select **raw**, then choose **JSON** in the format dropdown. Send:

```json
{
  "name": "Review project brief",
  "description": "Confirm the goals and requirements",
  "status": "Active"
}
```

The response has status `201 Created` and includes the new item with its assigned ID.

### PUT — replace the complete item

URL: `http://localhost:5000/api/items/1`

In **Body** → **raw** → **JSON**, provide every editable field:

```json
{
  "name": "Updated project brief",
  "description": "Confirm the updated goals and requirements",
  "status": "Completed"
}
```

PUT replaces all editable fields. Omitting a required field returns `400 Bad Request`.

### PATCH — update selected fields

URL: `http://localhost:5000/api/items/1`

In **Body** → **raw** → **JSON**, send only the field(s) to change:

```json
{
  "status": "Active"
}
```

### DELETE — remove an item

URL: `http://localhost:5000/api/items/1`

Select **DELETE** and click **Send**. This API returns `200 OK` with a confirmation message and the deleted item. A second deletion for the same ID returns `404 Not Found`.

## Postman tabs and responses

- **Params**: add URL query parameters, such as `name=pen` for the item filter. Postman appends them to the URL.
- **Headers**: for JSON request bodies, use `Content-Type` with value `application/json`. Choosing **Body** → **raw** → **JSON** usually adds this automatically.
- **Body**: use **raw** and choose **JSON** for POST, PUT, and PATCH. GET and DELETE do not require a request body.
- Click **Send**. The response pane shows the response body, while the status badge (for example, `200 OK`, `201 Created`, or `400 Bad Request`) shows the HTTP status code. The response body contains `success`, a message, and usually `data`; validation failures include an `errors` array.

## Project structure

```text
rest-api-practice-backend/
├── src/
│   ├── app.js
│   ├── server.js
│   ├── data/
│   │   └── items.js
│   └── routes/
│       └── items.js
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   └── components/
│   ├── package.json
│   └── README.md
├── .gitignore
├── package.json
└── README.md
```
