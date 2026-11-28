const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra }
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
