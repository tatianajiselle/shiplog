---
title: Shiplog now runs in GitLab CI and reads merge requests.
summary: Before, shiplog only read GitHub pull requests. Now `init --gitlab` adds a GitLab pipeline that comments a preview on each merge request and publishes the entry to GitLab Pages on merge.
type: feature
audience: [developers, operators]
tags: [gitlab, ci]
---

## What changed

- `--host gitlab` (the default when `GITLAB_CI` is true) reads merge requests through the GitLab API with `GITLAB_TOKEN`.
- `ingest --commit` and `draft --commit` find the merged pull request or merge request for a commit, and do nothing when there is none.
- `preview --comment` posts the preview as one comment and updates it on later runs, on GitHub or GitLab.
- `init --gitlab` writes `.gitlab/shiplog.yml` with a merge request preview job and a `pages` job, and includes it from `.gitlab-ci.yml`.
- Entries from GitLab show their merge request as `!N`.
- `repo` in the config accepts GitLab subgroup paths such as `group/subgroup/name`.
