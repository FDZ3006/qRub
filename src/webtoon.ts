// The browser and Worker must agree on the exact public path. Never forward a query.
export const webtoonPath =
	/^\/\d{8}_\d{1,4}\/[a-zA-Z0-9]{10,30}_(?:JPEG\/[\w.-]{1,160}\.jpe?g|PNG\/[\w.-]{1,160}\.png)$/i;
