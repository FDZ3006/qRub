// Read D1 metadata from the local runtime, including SELECTs normally using first().
export function metered(binding) {
	const totals = { queries: 0, read: 0, written: 0, size: 0 };
	function count(result) {
		const { rows_read, rows_written, size_after } = result.meta;
		if (![rows_read, rows_written, size_after].every(Number.isSafeInteger))
			throw Error("Missing simulator metrics");
		totals.queries++;
		totals.read += rows_read;
		totals.written += rows_written;
		totals.size = size_after;
		return result;
	}
	const db = {
		prepare(sql) {
			return {
				bind(...args) {
					const statement = binding.prepare(sql).bind(...args);
					return {
						statement,
						all: async () => count(await statement.all()),
						first: async () => count(await statement.all()).results[0],
						run: async () => count(await statement.run()),
					};
				},
			};
		},
		async batch(statements) {
			return (await binding.batch(statements.map((s) => s.statement))).map(
				count,
			);
		},
	};
	return { db, totals };
}
