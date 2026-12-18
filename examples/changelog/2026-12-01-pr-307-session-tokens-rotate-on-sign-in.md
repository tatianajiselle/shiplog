---
title: Session tokens rotate on every sign-in
date: 2026-12-01
type: security
summary: Each sign-in now issues a fresh session token and revokes the previous one, which closes a session-fixation gap on shared devices.
tags: [auth, sessions]
authors: [ines-d]
pr:
  number: 307
  url: https://example.com/orbit/pull/307
commit: c0ffee1234567890abcdef1234567890abcdef12
footprint:
  - area: API
    files: 5
    additions: 173
    deletions: 61
  - area: Database
    files: 1
    additions: 22
    deletions: 0
visuals:
  - diagram:
      before: |
        sequenceDiagram
          participant B as Browser
          participant A as API
          B->>A: Sign in (token T1)
          A-->>B: OK, keep T1
      after: |
        sequenceDiagram
          participant B as Browser
          participant A as API
          participant D as Deny list
          B->>A: Sign in (token T1)
          A->>D: Revoke T1
          A-->>B: OK, new token T2
    caption: A token presented at sign-in is never reused
---

## Behavior change

Each sign-in now issues a fresh session token and revokes the previous one, which closes a session-fixation gap on shared devices.

## Why

A token that survives a sign-in can be planted before the victim authenticates. Rotating on every sign-in removes that whole class of problem.

## What changed

- Sign-in always mints a new token and revokes any token presented with the request.
- Revoked tokens are kept in a short-lived deny list so in-flight requests fail closed.
- Security headers now include `Cache-Control: no-store` on auth responses.
