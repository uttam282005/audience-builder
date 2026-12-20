# Testing

## Backend

From the `backend/` directory, run the Go tests and vet check:

```sh
go test ./...
go vet ./...
```

CI runs both commands from `backend/`.

## Frontend

From the `frontend/` directory, install dependencies and run the Vitest suite:

```sh
npm ci
npm test
```

`npm test` runs `vitest run`. CI currently installs dependencies and runs `npm run build`; it does not run Vitest.
