## Behavior change

<!-- What behaves differently now? -->

Search results appear while you type.

People abandon search when results take a second to show up. This makes results appear while typing so finding a project feels instant.

Second paragraph with more context.

## What changed

- Debounced query input at 120 ms
- Added a `SearchCache` keyed by normalized query

## Visuals

|             | Before                                                                                                | After                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Search page | <img width="600" alt="Search with spinner" src="https://github.com/user-attachments/assets/before-1"> | ![Instant results](https://github.com/user-attachments/assets/after-1) |

![Mobile layout](https://example.com/mobile.png)

## Testing

- [x] unit tests

## Changelog

- [ ] Feature
- [x] Improvement
- [ ] Fix
      stage: beta
      tags: search, perf
