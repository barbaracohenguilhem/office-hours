# Go office hours

Small practice space next to the Office Hours TypeScript game. It is not part of the game build.

## Setup

Go **1.27+** (installed via Homebrew on this machine).

```sh
cd learn-go
go run .
go test ./...
```

Optional: pass a name — `go run . Maya`

## What’s here

| Path | Purpose |
|------|---------|
| `main.go` | CLI entry: print a welcome line |
| `desk/` | Package with `Welcome` + tests |

## Suggested next exercises (pick one)

1. Add `desk.ShiftGreeting(hour int) string` that returns morning / afternoon / evening copy; cover it with table-driven tests.
2. Add a `desk.Note` struct with `Author` and `Body`, plus `Format() string`.
3. Write a tiny `go test` that fails on purpose, watch the output, then fix it.

Keep changes inside `learn-go/` so the Vite game stays untouched.
