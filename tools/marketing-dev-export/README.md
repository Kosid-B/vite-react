# Marketing Development aggregate exporter (Rust, synthetic input only)

A narrow first slice of the CEO AI Thailand → Marketing OS handoff. The repo's existing TypeScript exporter is unchanged. This standalone CLI only takes deliberately synthetic aggregate funnel rows from stdin, translates approved segment aliases and emits JSON. It has no network code, Supabase credentials, user/identity fields, API server, database reads/writes, or deployment hooks. It does not prove that stdin was generated in Development; the pinned fixture identifier and synthetic marker prevent accidentally treating output as live or authoritative evidence.

From this directory, with Rust 1.70+ and Cargo:
```sh
cargo test --offline
cargo run --offline -- --synthetic ceo-development-fixture < fixtures/synthetic.tsv
```

Input TSV has exactly four fields: seg, visitors, cta, signup. Below 100 visitors, counts and rate are null; these are not zero. The cohort floor follows the producer's minimum for reporting rates and additionally suppresses low-cohort raw counts in this prototype. Evidence remains a hypothesis. Unknown segments, business-type codes, duplicate segments and arbitrary additional fields are rejected rather than inferred. Absence of a segment is not evidence of zero conversions. Development only. Before any live path: verify and scope an approved aggregate data source, machine identity and explicit workspace pair; independently prove receiver isolation and no access to website accounts or person-level events.

Verification status: the sandbox used for this draft did not provide rustc or Cargo. Rust unit tests are included but have not been executed.
