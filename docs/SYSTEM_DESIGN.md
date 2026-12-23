# Architectural Design Document

This document describes the architecture implemented in this repository. The application is a small audience preview tool: an operator defines event-count rules and evaluates them against anonymous users and their recorded events.

## Components and preview flow

```mermaid
flowchart LR
    Frontend["Frontend<br/>React and TypeScript"] -->|POST /v1/audiences/preview| API["Go API handler"]
    API -->|Validate PreviewRequest| Validator["Domain validator"]
    API -->|Validated request| Evaluator["Audience evaluator"]
    Evaluator -->|SQL query| SQLite[("SQLite store<br/>users and events")]
    SQLite -->|Matching IDs and counts| Evaluator
    Evaluator -->|PreviewResponse with evidence| API
    API -->|JSON response| Frontend
```

The frontend is a React and TypeScript single-page application built with Vite. `App` owns the selected `asOf` time, request/result state, loading and error state, and the last request for retry. `AudienceForm` builds a named set of conditions and performs basic client-side checks; `AudienceResults` displays matching members, evidence, empty/loading states, and retryable errors. `Header` displays the as-of date. The typed API client selects its base URL from `VITE_API_URL`, or uses localhost during local development and the configured hosted backend otherwise. It submits previews with `fetch`.

The backend is a Go HTTP service. `cmd/server` reads configuration, opens and seeds the SQLite store, constructs the evaluator and API handler, and serves HTTP. The API layer owns routing, JSON decoding, validation, response envelopes, CORS, request logging, and panic recovery. The validator enforces the domain contract; the evaluator builds and runs the SQLite query; the store owns schema initialization and deterministic sample data.

For a preview, the form sends `POST /v1/audiences/preview` with JSON. The handler caps the body at 1 MiB, rejects unknown JSON fields, decodes a `PreviewRequest`, validates it, then invokes the evaluator with the request context. The evaluator returns matching members and evidence. The handler serializes a JSON response, which the frontend renders. A failed fetch or non-2xx response is represented as an `ApiError`; the UI retains the request so the operator can retry.

```mermaid
sequenceDiagram
    actor Operator
    participant Form as AudienceForm
    participant App
    participant Client as Typed API client
    participant API as Go API handler
    participant Validator as Domain validator
    participant Evaluator as Audience evaluator
    participant SQLite as SQLite store
    participant Results as AudienceResults

    Operator->>Form: Submit audience conditions
    Form->>App: onSubmit(PreviewRequest)
    App->>Client: previewAudience(request)
    Client->>API: POST /v1/audiences/preview (JSON)
    API->>API: Limit body and decode strict JSON
    API->>Validator: ValidatePreviewRequest
    alt Invalid request
        Validator-->>API: Field errors
        API-->>Client: HTTP 400 error envelope
    else Valid request
        Validator-->>API: No errors
        API->>Evaluator: Evaluate(request context, request)
        Evaluator->>SQLite: Query users and matching event counts
        SQLite-->>Evaluator: Matching IDs and condition counts
        Evaluator-->>API: PreviewResponse with evidence
        API-->>Client: HTTP 200 JSON response
    end
    Client-->>App: Response or ApiError
    App->>Results: Update result or error state
    Results-->>Operator: Render members, evidence, or error
```

## API contract and validation

The request contains `name`, `asOf`, and `conditions`. Each condition contains `eventType`, `operator`, `count`, and `withinDays`. Supported event types are `page_view`, `product_view`, `add_to_cart`, `checkout_started`, and `purchase`. Supported operators are `at_least` and `exactly`. Conditions are ANDed: every condition must pass for a user to qualify.

The backend requires a nonblank name of at most 256 characters, a parseable RFC 3339 timestamp (fractional seconds are accepted) or ISO date, and 1–25 conditions. Counts must be nonnegative; windows must be 1–365 days. Invalid JSON and domain validation both return HTTP 400 with an `error`, `message`, and structured `details` entries (`field`, `issue`). The body limit and strict unknown-field decoding also prevent oversized or misspelled payloads from being silently accepted. Evaluation failures return HTTP 500 with an `evaluation_error` envelope; recovered panics return `internal_server_error`. Successful previews return HTTP 200 with the submitted name and as-of string, a `total`, and a `members` array. Each member has an `anonymousId` and one evidence item per condition, containing its event type and observed count. Results are ordered by anonymous ID. `GET /health` returns status, build version (default `dev`), and current UTC timestamp.

## Persistence and evaluation

The store uses SQLite through the pure-Go `modernc.org/sqlite` driver. Startup creates `users(anonymous_id PRIMARY KEY, created_at)` and `events(id PRIMARY KEY, anonymous_id, event_type, timestamp)`, with an event-to-user foreign key. Indexes cover `(event_type, timestamp, anonymous_id)` and `anonymous_id`. The store limits the pool to one open connection. By default, startup seeds only an empty user table in a transaction. The deterministic dataset is anchored at `2026-09-29T00:00:00Z` and includes matching users, in-window purchasers, insufficient and stale activity, events after `asOf`, exact window-boundary events, and users with other event types. `-reset-seed` replaces the sample data; `-seed=false` disables automatic seeding.

Evaluation is performed in SQLite rather than loading event streams into Go. A `user_universe` CTE selects all known users. Each condition adds a CTE that groups matching event rows by user and counts rows for the requested type and time range. The query left-joins these counts to the universe, converts missing counts to zero with `COALESCE`, applies the operator and threshold for every condition, and selects the counts alongside each matching ID. Those projected counts become the response evidence. Keeping users as the starting universe is essential for rules such as exactly zero purchases: users with no matching event rows still receive count zero. Query values (event types, bounds, thresholds) are bound parameters; generated aliases and SQL structure are internal.

Each condition uses an inclusive window from `asOf.AddDate(0, 0, -withinDays)` through `asOf`, with UTC-normalized RFC 3339 bounds. Events exactly at either boundary count, and later events do not. The sample data exercises these semantics. The UI submits its as-of value; preview evaluation does not depend on the server's current time.

## Runtime and operational behavior

The server listens on port 8080 by default. `-port` or `PORT` sets the port; `-db` or `DB_PATH` sets the SQLite path (default `audience.db`, with `:memory:` supported). `-seed` defaults true and `-reset-seed` defaults false. The HTTP server sets 10-second read, 15-second write, and 60-second idle timeouts. Middleware adds permissive CORS headers, structured request logs without request bodies, and panic recovery. The health endpoint is an HTTP liveness response; it does not probe the database on every request. On interrupt or SIGTERM, the process calls `http.Server.Shutdown` with a five-second deadline, then closes the database through deferred cleanup.

## Future considerations

The current implementation is a single Go service backed by SQLite and synchronous exact evaluation. If measured workload or deployment needs outgrow that setup, possible recommendations include a server database for concurrent writes, partitioned or columnar event storage for large analytical scans, pre-aggregated counts/bitmaps, or asynchronous jobs for large exports. These are options for future investigation, not components or capabilities currently implemented here.
