# Temporary single-instance plugin for Whitey

Tauri's [2.5.5 release](https://crates.io/crates/tauri-plugin-single-instance/2.5.5) requires zbus 5 on Linux.
[RUSTSEC-2026-0724](https://github.com/RustSec/advisory-db/blob/main/crates/zbus/RUSTSEC-2026-0724.md) requires zbus 6.9 or later.
We keep the plugin source here until Tauri publishes the migration, so release builds never fetch an unmerged branch.

* The source and MIT license come from the 2.5.5 crate, SHA-256 `726b6da0dd5bd1344f84f4108a622c07d01923baacb5c803a605189672c5352f`.
* Only `src/platform_impl/linux.rs` differs. It matches [Tauri PR 3759](https://github.com/tauri-apps/plugins-workspace/pull/3759) at `f88a7fdae2e6467803a5ac7fd5cc58f066b4eb58`, Git blob `4bb95403cdfdd592bc29b36cc091922823b6fc64`. It uses the async connection on Tauri's runtime. The callback must never block on D-Bus or release the instance lock.
* The local manifest spells out the workspace dependencies, enables Tokio's multi-thread runtime and requires the patched zbus. We use the [MIT license](LICENSE_MIT).

When a stable plugin no longer pulls zbus 5, change the path dependency in the app manifest back to crates.io and remove this folder. Check the lockfile with Cargo audit and run the offline two-process test in `scripts/linux/desktop.py` plus the Windows upgrade checks.
