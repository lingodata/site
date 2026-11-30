---
spec: alpha
section: "2"
title: Rules
reviewed: 2026-11-04
---

# 2. Rules

## 2.1 IDs

```yaml rule
code: ALPHA_TWO
requirement: SHOULD
text: >
  Identifiers SHOULD be stable across versions.
since: 0.1.0
```

```yaml rule
code: ALPHA_THREE
requirement: MAY
text: >
  Implementations MAY expose identifiers in a short form.
since: 0.2.0
implements: x
```

```yaml rule-ref
code: ALPHA_ONE
```

See Beta `BETA_ONE` and Beta section 1.1 for the other side.

Within this spec, section 1.1 defines the scope. The `NOT_FOUND` token is not a rule.

As stated in [RFC 1, section 9.9](https://example.com), links stay untouched.

Read sections 1 and 2 first.

```mermaid
graph TD
  A[Alpha] --> B[Beta]
```

## 2.2 Errors

| Code | Condition |
|---|---|
| `NOT_FOUND` | The identified thing does not exist |
| `ALPHA_IGNORED` | A value was ignored instead of failing with `NOT_FOUND` |

| Error code | Status |
|---|---|
| `NOT_FOUND` | 404 |
