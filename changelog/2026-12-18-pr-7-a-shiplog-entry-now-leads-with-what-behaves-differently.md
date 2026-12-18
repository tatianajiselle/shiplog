---
title: A shiplog entry now leads with what behaves differently
date: 2026-12-18
type: improvement
audience:
  - developers
summary: 'PRs describe the change under ## Behavior change. Its first line becomes the entry title and the next paragraph the summary; the PR title stays next to the PR link. A ## Why section is optional. PRs that still use ## Intent parse as before. "No behavior change" tags the entry…'
authors:
  - tatianajiselle
pr:
  number: 7
  url: https://github.com/tatianajiselle/shiplog/pull/7
  title: Make the behavior change the heart of a shiplog
commit: ed8a6efb5327
footprint:
  - area: Tests
    files: 8
    additions: 89
    deletions: 26
  - area: Docs
    files: 3
    additions: 57
    deletions: 47
  - area: CLI
    files: 6
    additions: 54
    deletions: 14
  - area: Demo
    files: 11
    additions: 51
    deletions: 11
  - area: Templates
    files: 3
    additions: 15
    deletions: 7
  - area: Site
    files: 3
    additions: 7
    deletions: 5
  - area: Action
    files: 1
    additions: 2
    deletions: 2
  - area: Tooling
    files: 1
    additions: 1
    deletions: 1
---

## Behavior change

PRs describe the change under `## Behavior change`. Its first line becomes the entry title and the next paragraph the summary; the PR title stays next to the PR link. A `## Why` section is optional. PRs that still use `## Intent` parse as before. "No behavior change" tags the entry internal. The tagline is now "What behaves differently, and since when."

## Why

A behavior change can be checked against the diff and the tests, so an agent can draft it and the author confirms it. A "why" can't be read from the code, so it becomes optional.

## What changed

- The parser reads Behavior change (aliases: Intent, Behavior, Impact) and an optional Why (aliases: Motivation, Context, Problem, Background).
- The entry title is the Behavior change headline, or the PR title if the headline is missing or over 120 characters, with a warning. The PR title is stored on the entry and shown next to the PR link.
- The summary is the next paragraph of Behavior change, then What changed, then Why.
- Both PR templates, the `shiplog new` starter entry, the empty state, README, CONTRIBUTING, action.yml and the package description use the new wording.
- The default site description is "What behaves differently, and since when."
- Each demo entry's summary is now its Behavior change, and its old intent became its Why.
- New tests cover the Intent alias, the optional Why section, "No behavior change" and the headline rules.
