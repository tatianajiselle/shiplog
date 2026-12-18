---
title: API v1 task endpoints now require pagination
date: 2026-11-28
type: breaking
summary: List endpoints under /v1/tasks return at most 100 items per page and a cursor. Clients that expected every task in one response need to follow the cursor.
tags: [api, pagination]
authors: [sana-v, remy-o]
pr:
  number: 301
  url: https://example.com/orbit/pull/301
commit: 0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b
footprint:
  - area: API
    files: 11
    additions: 402
    deletions: 233
  - area: Docs
    files: 3
    additions: 140
    deletions: 22
---

## Behavior change

List endpoints under /v1/tasks return at most 100 items per page and a cursor. Clients that expected every task in one response need to follow the cursor.

## Why

Unbounded list responses were the top cause of API timeouts and memory spikes. A hard page size protects every customer's latency, including the ones sending the large requests.

## What changed

- `GET /v1/tasks` and `GET /v1/projects/{id}/tasks` return `{ data, next_cursor }`.
- `limit` defaults to 50 and is capped at 100.
- The official SDKs paginate automatically from version 4.0. Direct callers follow `next_cursor`:

```ts
let cursor: string | undefined;
do {
  const page = await orbit.tasks.list({ cursor, limit: 100 });
  handle(page.data);
  cursor = page.next_cursor;
} while (cursor);
```
