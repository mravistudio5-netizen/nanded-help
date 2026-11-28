const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra }
});
const readBody = async request => {
  try { return await request.json(); } catch { return null; }
};
const adminAuthorized = async (request, env) => {
  const configured = env.ADMIN_API_TOKEN;
  const supplied = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!configured || !supplied || supplied.length > 512) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(configured)),
    crypto.subtle.digest("SHA-256", encoder.encode(supplied))
  ]);
  const aa = new Uint8Array(a), bb = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
};
const statuses = ["source_listed","official_directory_listed","contact_checked","owner_verified","rejected","closed"];
const bookingStatuses = ["new","contacted","accepted","rejected","completed","cancelled"];
const claimStatuses = ["pending","approved","rejected"];
const adminRoute = async (request, env, url) => {
  if (!env.DB) return json({ error: "Database unavailable." }, 503);
  if (!await adminAuthorized(request, env)) return json({ error: "Unauthorized." }, 401);
  const method = request.method;
  const path = url.pathname;
  if (method === "GET" && path === "/api/admin/summary") {
    const [businesses, pending, claims, bookings] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS count FROM businesses").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM businesses WHERE verification_status IN ('source_listed','official_directory_listed') AND active=1").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM provider_claims WHERE status='pending'").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM booking_requests WHERE status='new'").first()
    ]);
    return json({ businesses: businesses.count, pending_review: pending.count, pending_claims: claims.count, new_bookings: bookings.count });
  }
  if (method === "GET" && path === "/api/admin/businesses") {
    const status = url.searchParams.get("status") || "";
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100) || 100, 1), 200);
    const rows = status && statuses.includes(status)
      ? await env.DB.prepare("SELECT b.*, c.name_en AS category, t.name_en AS taluka FROM businesses b LEFT JOIN categories c ON c.id=b.category_id LEFT JOIN talukas t ON t.id=b.taluka_id WHERE b.verification_status=? ORDER BY b.updated_at DESC LIMIT ?").bind(status, limit).all()
      : await env.DB.prepare("SELECT b.*, c.name_en AS category, t.name_en AS taluka FROM businesses b LEFT JOIN categories c ON c.id=b.category_id LEFT JOIN talukas t ON t.id=b.taluka_id ORDER BY b.updated_at DESC LIMIT ?").bind(limit).all();
    return json({ businesses: rows.results || [] });
  }
  const businessMatch = path.match(/^\/api\/admin\/businesses\/([^/]+)$/);
  if (method === "PATCH" && businessMatch) {
    const body = await readBody(request);
    if (!body || !statuses.includes(body.verification_status)) return json({ error: "Invalid verification status." }, 400);
    const id = decodeURIComponent(businessMatch[1]);
    const active = ["rejected","closed"].includes(body.verification_status) ? 0 : 1;
    const result = await env.DB.prepare("UPDATE businesses SET verification_status=?, active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(body.verification_status, active, id).run();
    if (!result.meta?.changes) return json({ error: "Business not found." }, 404);
    await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"business_status_changed","business",id,body.note || body.verification_status).run();
    return json({ ok: true, id, verification_status: body.verification_status, active });
  }
  if (method === "GET" && path === "/api/admin/claims") {
    const rows = await env.DB.prepare("SELECT pc.*, b.name AS business_name FROM provider_claims pc LEFT JOIN businesses b ON b.id=pc.business_id ORDER BY pc.created_at DESC LIMIT 200").all();
    return json({ claims: rows.results || [] });
  }
  const claimMatch = path.match(/^\/api\/admin\/claims\/([^/]+)$/);
  if (method === "PATCH" && claimMatch) {
    const body = await readBody(request);
    if (!body || !claimStatuses.includes(body.status)) return json({ error: "Invalid claim status." }, 400);
    const id = decodeURIComponent(claimMatch[1]);
    const result = await env.DB.prepare("UPDATE provider_claims SET status=?, reviewed_at=CURRENT_TIMESTAMP WHERE id=?").bind(body.status,id).run();
    if (!result.meta?.changes) return json({ error: "Claim not found." }, 404);
    if (body.status === "approved") {
      await env.DB.prepare("UPDATE businesses SET verification_status='owner_verified', updated_at=CURRENT_TIMESTAMP WHERE id=(SELECT business_id FROM provider_claims WHERE id=?)").bind(id).run();
    }
    await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"claim_reviewed","provider_claim",id,body.status).run();
    return json({ ok: true, id, status: body.status });
  }
  if (method === "GET" && path === "/api/admin/bookings") {
    const rows = await env.DB.prepare("SELECT br.*, b.name AS business_name FROM booking_requests br JOIN businesses b ON b.id=br.business_id ORDER BY br.created_at DESC LIMIT 200").all();
    return json({ bookings: rows.results || [] });
  }
  const bookingMatch = path.match(/^\/api\/admin\/bookings\/([^/]+)$/);
  if (method === "PATCH" && bookingMatch) {
    const body = await readBody(request);
    if (!body || !bookingStatuses.includes(body.status)) return json({ error: "Invalid booking status." }, 400);
    const id = decodeURIComponent(bookingMatch[1]);
    const result = await env.DB.prepare("UPDATE booking_requests SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(body.status,id).run();
    if (!result.meta?.changes) return json({ error: "Booking not found." }, 404);
    await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"booking_status_changed","booking",id,body.status).run();
    return json({ ok: true, id, status: body.status });
  }
  return json({ error: "Not found." }, 404);
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/admin/")) return adminRoute(request, env, url);
    if (url.pathname === "/api/health") {
      if (!env.DB) return json({ ok: false, database: "not_configured" }, 503);
      try {
        await env.DB.prepare("SELECT 1").first();
        return json({ ok: true, service: "nanded-help-api", database: "connected" });
      } catch {
        return json({ ok: false, database: "connection_failed" }, 503);
      }
    }
    if (url.pathname === "/api/businesses") {
      if (!env.DB) return json({ error: "Database is not configured." }, 503);
      const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
      const category = (url.searchParams.get("category") || "").trim().slice(0, 80);
      const taluka = (url.searchParams.get("taluka") || "").trim().slice(0, 80);
      const type = (url.searchParams.get("type") || "").trim().slice(0, 40);
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
      const offset = Math.max(Number(url.searchParams.get("offset") || 0) || 0, 0);
      const where = ["b.active = 1", "b.verification_status NOT IN ('rejected','closed')"];
      const binds = [];
      if (q) {
        where.push("(b.name LIKE ? OR b.description LIKE ? OR b.subcategory LIKE ? OR b.locality LIKE ? OR b.village LIKE ?)");
        const term = `%${q}%`;
        binds.push(term, term, term, term, term);
      }
      if (category) { where.push("(c.id = ? OR c.name_en = ?)"); binds.push(category, category); }
      if (taluka) { where.push("(t.name_en = ? OR t.id = ?)"); binds.push(taluka, taluka); }
      if (type) { where.push("b.business_type = ?"); binds.push(type); }
      const sql = `
        SELECT b.id, b.name, b.slug, b.subcategory, b.business_type, b.description,
          b.phone, b.whatsapp, b.website, b.address, b.locality, b.village,
          b.pincode, b.latitude, b.longitude, b.google_maps_url,
          b.source_name, b.source_url, b.source_checked_at, b.verification_status,
          c.name_en AS category, c.name_mr AS category_mr,
          t.name_en AS taluka, t.name_mr AS taluka_mr
        FROM businesses b
        LEFT JOIN categories c ON c.id = b.category_id
        LEFT JOIN talukas t ON t.id = b.taluka_id
        WHERE ${where.join(" AND ")}
        ORDER BY CASE b.verification_status WHEN 'owner_verified' THEN 0 WHEN 'contact_checked' THEN 1 ELSE 2 END, b.name
        LIMIT ? OFFSET ?`;
      try {
        const result = await env.DB.prepare(sql).bind(...binds, limit, offset).all();
        return json({ businesses: result.results || [], limit, offset }, 200, {
          "Cache-Control": "public, max-age=60, s-maxage=300"
        });
      } catch {
        return json({ error: "Could not retrieve business listings." }, 500);
      }
    }
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    return env.ASSETS.fetch(request);
  }
};
