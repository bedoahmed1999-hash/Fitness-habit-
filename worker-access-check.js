/* Access check for the coach Worker (fitness-habit.drabdelrahmananter.workers.dev)
 *
 * Drop this into the existing Worker and call it at the top of the fetch handler, before any model
 * call. It needs no service account and no new secret: the app already sends the signed-in account's
 * Firebase ID token, and the access record is read with that same token through the public API.
 *
 * Three lines at the top of the fetch handler:
 *
 *   const uid = await verifyIdToken(request, PROJECT_ID);
 *   if (!uid) return json({error:'sign in required'}, 401);
 *   if (await accessLevel(uid, bearer(request), PROJECT_ID) < 3) return json({error:'this needs access level 3'}, 403);
 *
 * Until this is deployed, level 3 is enforced in the app only, which anyone can edit on their own
 * phone. After it is deployed, the level lives where the browser cannot write it.
 */

const PROJECT_ID = 'fitness-habit-83003';

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
}

function bearer(request) {
  const h = request.headers.get('Authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : '';
}

function b64urlToBytes(s) {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b.length % 4 ? '='.repeat(4 - (b.length % 4)) : '';
  const raw = atob(b + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function pemToBytes(pem) {
  const body = pem.replace(/-----BEGIN CERTIFICATE-----/, '').replace(/-----END CERTIFICATE-----/, '').replace(/\s+/g, '');
  return b64urlToBytes(body.replace(/\+/g, '-').replace(/\//g, '_'));
}

let _certs = { at: 0, map: {} };

async function certs() {
  const now = Date.now();
  if (_certs.map && now - _certs.at < 3600e3 && Object.keys(_certs.map).length) return _certs.map;
  const res = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  const map = await res.json();
  _certs = { at: now, map };
  return map;
}

/* Returns the uid, or '' when the token is missing, malformed, expired, or not signed by Google. */
async function verifyIdToken(request, projectId) {
  const token = bearer(request);
  if (!token) return '';
  const parts = token.split('.');
  if (parts.length !== 3) return '';
  let head, body;
  try {
    head = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    body = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  } catch (e) { return '' }
  if (head.alg !== 'RS256' || !head.kid) return '';
  const now = Math.floor(Date.now() / 1000);
  if (!(Number(body.exp) > now) || !(Number(body.iat) <= now + 60)) return '';
  if (body.aud !== projectId) return '';
  if (body.iss !== 'https://securetoken.google.com/' + projectId) return '';
  if (!body.sub) return '';
  const map = await certs();
  const pem = map[head.kid];
  if (!pem) return '';
  try {
    const key = await crypto.subtle.importKey('spki', pemToBytes(pem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]),
      new TextEncoder().encode(parts[0] + '.' + parts[1]));
    return ok ? String(body.sub) : '';
  } catch (e) { return '' }
}

/* Reads access/<uid> with the caller's own token. The rules let any signed-in account read it. */
async function accessLevel(uid, idToken, projectId) {
  if (!uid || !idToken) return 0;
  const url = 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/access/' + encodeURIComponent(uid);
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + idToken } });
  if (!res.ok) return 0;
  const j = await res.json().catch(() => null);
  const f = j && j.fields && j.fields.level;
  const n = f ? Number(f.integerValue || f.doubleValue || 0) : 0;
  return (n === 1 || n === 2 || n === 3) ? n : 0;
}
