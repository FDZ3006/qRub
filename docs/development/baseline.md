# Snapshot baseline

Use this measurement to tell a change in request count from a change in payload size. A library with few titles and a long edit history can cost more per save than a much larger collection with short histories.

## Reproduce

After [installing the pinned dependencies](../DEVELOPMENT_SETUP.md), run `node tests/snapshot-baseline.mts` from the repository root in a separate Node 24 process. It prints JSON and takes no user input. The [fixture](../../tests/snapshot-baseline.mts) fixes the clock and ID stream and replaces fetch and the storage preference in its own process. Requests go to [the library handler](../../beta/library.mjs) backed by [in-memory SQLite](../../tests/d1.mjs). It never needs a deployed Worker or browser profile.

Each row starts from one add per fictional title and the specified number of edits **per title**, with no uploads. The first two of nine edit-and-refresh cycles warm up the code. The median covers the last seven. Each cycle checks that the new position was read back. A seed that exceeds the [client's limits](../../src/cloud.ts) is reported without trying to save it.

## Reference measurement

2026-12-28, Linux x64, Node 24.24.0, application code at `85a6619`. All sizes are bytes. Raw and gzip describe the seed, command is the first edit, and PUT is the first actual base64 request body after editing. Times include validation, compression, local database work and refresh. They exclude UI rendering, network latency, authentication and production Worker scheduling.

| Titles | Edits each | Events | Raw | Gzip | Command | PUT | Median ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 67 | 1 | 134 | 194,925 | 11,700 | 175 | 15,780 | 18 |
| 67 | 10 | 737 | 1,079,568 | 59,666 | 177 | 79,692 | 66 |
| 67 | 100 | 6,767 | 9,946,500 | 537,706 | 179 | 717,088 | 614 |
| 67 | 250 | 16,817 | 24,764,250 | 1,333,849 | 179 | Skipped | |
| 300 | 10 | 3,300 | 4,843,629 | 266,823 | 177 | 355,904 | 296 |
| 1,000 | 1 | 2,000 | 2,915,289 | 172,404 | 175 | 230,052 | 180 |

Every completed row ended with `GET PUT HEAD GET` on `/library`. The client reads before mutation, writes a full snapshot, then checks the revision and fetches the collection again. The benchmark explicitly calls refresh. It does not count session checks or background focus events.

At 67 titles and 100 edits per title, a 179-byte command sent 717,088 bytes. At 250 edits both the raw and compressed budgets were exceeded. These examples depend on the content, edit mix and compressibility. Do not use the title or edit count as a capacity guarantee.

## Compare a change

Run the same script on both revisions using the same machine and toolchain. Compare request sequences and byte counts first. Report timings separately and repeat runs before drawing a speed conclusion. A faster read must still detect a changed owner, expired session, stale revision and deletion. Check both [conflicts](../../tests/cloud.test.mts) and [recovery](../maintenance/recovery.md) before adopting a new path.

## Revision-aware refresh

The same fixture on Linux x64 with Node 24.24.0 produced these medians in milliseconds. The first column of timings is a fresh run of the pre-change code. Each later column is a separate invocation on the same machine.

| Titles | Edits each | Before (727083f) | After (a3824bd) | Repeat (a3824bd) |
| ---: | ---: | ---: | ---: | ---: |
| 67 | 1 | 15.26 | 9.78 | 8.75 |
| 67 | 10 | 69.21 | 31.91 | 33.23 |
| 67 | 100 | 587.99 | 305.24 | 251.74 |
| 300 | 10 | 296.39 | 122.27 | 150.86 |
| 1,000 | 1 | 169.39 | 75.74 | 80.30 |

All completed cases went from `GET PUT HEAD GET` to `PUT HEAD` on `/library` after the initial read. Each PUT still sends a whole snapshot. All first PUT sizes stayed the same, including 717,088 bytes for 67 titles with 100 edits each. The 250-edit case still exceeds both budgets. Timings include a simulated server and vary with local CPU load. They cannot predict production latency or account quota consumption.

The [browser fixture](../../tests/save.mts) separately checks that paired foreground events cause one session lookup and one HEAD when unchanged, with an additional GET on a new revision. It also covers a dropped write response, an accepted save followed by a failed refresh, and a stale revision racing a second device.
