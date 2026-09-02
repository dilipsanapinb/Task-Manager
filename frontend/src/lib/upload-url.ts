// Shared, dependency-free helper for normalizing uploaded-file URLs.
//
// Uploaded screenshots/avatars used to be persisted with an absolute host
// baked in at upload time (e.g. "http://192.168.1.78:5001/api/uploads/<id>").
// That breaks the moment the content is viewed from a different host/IP than
// the uploader used (another device on the LAN, or after the host's DHCP IP
// changes). Rewriting to a host-relative "/api/uploads/<id>" makes it resolve
// against the viewer's current origin, which the next.config.ts /api rewrite
// then proxies to the backend. Host-independent by design, so it yields
// identical output on server and client (no hydration mismatch).
const ABSOLUTE_UPLOAD_URL = /https?:\/\/[^/\s"')]+\/api\/uploads\//g;

export function normalizeUploadUrls(text: string): string {
  return text.replace(ABSOLUTE_UPLOAD_URL, '/api/uploads/');
}
