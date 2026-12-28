type Translate = (english: string, indonesian: string) => string;

export function failureCode(error: unknown) {
	if (
		error instanceof TypeError ||
		(error instanceof Error && error.name === "TimeoutError")
	)
		return "offline";
	if (error instanceof Error && error.name === "QuotaExceededError")
		return "quota";
	return error instanceof Error ? error.message : "invalid";
}

export function saveProblem(code: string, t: Translate) {
	switch (code) {
		case "queueFull":
			return t(
				"This edit was not queued. Resolve the previous change first.",
				"Edit ini belum masuk antrean. Selesaikan perubahan sebelumnya dahulu.",
			);
		case "queued":
			return t(
				"A change is waiting on this device. Refresh to check delivery before editing again.",
				"Satu perubahan menunggu di perangkat ini. Segarkan untuk memeriksa pengiriman sebelum mengedit lagi.",
			);
		case "snapshotSize":
			return t(
				"This library exceeds the sync size limit. Try a smaller import or cover.",
				"Koleksi melebihi batas ukuran sinkronisasi. Coba impor atau sampul yang lebih kecil.",
			);
		case "quota":
			return t(
				"Browser storage is full. Free up space without clearing qRub data.",
				"Penyimpanan browser penuh. Kosongkan ruang tanpa menghapus data qRub.",
			);
		case "storage":
			return t(
				"Browser storage is unavailable. Check site permissions.",
				"Penyimpanan browser tidak tersedia. Periksa izin situs.",
			);
		case "rate":
			return t(
				"Too many requests. Try again later.",
				"Terlalu banyak permintaan. Coba lagi nanti.",
			);
		case "service":
			return t(
				"Sync is temporarily unavailable. Check the library before retrying.",
				"Sinkronisasi sedang tidak tersedia. Periksa koleksi sebelum mencoba lagi.",
			);
		case "offline":
			return t(
				"Connection interrupted. Check the library before retrying.",
				"Koneksi terputus. Periksa koleksi sebelum mencoba lagi.",
			);
		case "conflict":
			return t(
				"Changes detected. Reopen to review.",
				"Ada perubahan. Buka ulang untuk meninjau.",
			);
		case "refresh":
			return t(
				"Save accepted. Refresh to see the latest library.",
				"Penyimpanan diterima. Segarkan untuk melihat koleksi terbaru.",
			);
		case "limit":
			return t(
				"Size or capacity exceeded.",
				"Batas ukuran atau kapasitas terlampaui.",
			);
		case "missingAsset":
			return t(
				"Use portable backup for missing uploads",
				"Gunakan backup portabel untuk gambar yang hilang",
			);
	}
}
