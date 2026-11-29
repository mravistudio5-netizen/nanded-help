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

const sha256 = async value => { const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)); return [...new Uint8Array(d)].map(x=>x.toString(16).padStart(2,"0")).join(""); };
const enforceRateLimit = async (request,env,scope,maxHits,windowSeconds) => {
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 const key=await sha256(scope+":"+ip);
 const now=Math.floor(Date.now()/1000),windowStart=Math.floor(now/windowSeconds)*windowSeconds;
 const row=await env.DB.prepare("INSERT INTO api_rate_limits (key_hash,window_start,hits) VALUES (?,?,1) ON CONFLICT(key_hash) DO UPDATE SET hits=CASE WHEN api_rate_limits.window_start < excluded.window_start THEN 1 ELSE api_rate_limits.hits+1 END,window_start=MAX(api_rate_limits.window_start,excluded.window_start) RETURNING hits").bind(key,windowStart).first();
 return (row?.hits||0)<=maxHits;
};
const dealerAuthorized = async (request,env) => {
 const token=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim(); if(!token||token.length>200)return null;
 const row=await env.DB.prepare("SELECT dat.id AS access_id,dat.business_id,b.name AS business_name FROM dealer_access_tokens dat JOIN businesses b ON b.id=dat.business_id WHERE dat.token_hash=? AND dat.active=1 AND (dat.expires_at IS NULL OR dat.expires_at>CURRENT_TIMESTAMP) AND b.active=1 AND b.verification_status='owner_verified'").bind(await sha256(token)).first();
 if(row)await env.DB.prepare("UPDATE dealer_access_tokens SET last_used_at=CURRENT_TIMESTAMP WHERE id=?").bind(row.access_id).run(); return row||null;
};


const statuses = ["source_listed","official_directory_listed","contact_checked","owner_verified","rejected","closed"];
const bookingStatuses = ["new","contacted","accepted","rejected","completed","cancelled"];
const claimStatuses = ["pending","approved","rejected"];
const registrationStatuses = ["pending","approved","rejected"];
const adminRoute = async (request, env, url) => {
  if (!env.DB) return json({ error: "Database unavailable." }, 503);
  if (!await adminAuthorized(request, env)) return json({ error: "Unauthorized." }, 401);
  const method = request.method;
  const path = url.pathname;
  if (method === "GET" && path === "/api/admin/summary") {
    const [businesses, pending, claims, bookings, registrations] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS count FROM businesses").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM businesses WHERE verification_status IN ('source_listed','official_directory_listed') AND active=1").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM provider_claims WHERE status='pending'").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM booking_requests WHERE status='new'").first(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM business_registration_requests WHERE status='pending'").first()
    ]);
    return json({ businesses: businesses.count, pending_review: pending.count, pending_claims: claims.count, new_bookings: bookings.count, pending_registrations: registrations.count });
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

  if (method === "GET" && path === "/api/admin/registrations") {
    const rows = await env.DB.prepare("SELECT * FROM business_registration_requests WHERE status = 'pending' ORDER BY created_at DESC LIMIT 200").all();
    return json({ registrations: rows.results || [] });
  }
  const registrationMatch = path.match(/^\/api\/admin\/registrations\/([^/]+)$/);
  if (method === "PATCH" && registrationMatch) {
    const body = await readBody(request);
    if (!body || !registrationStatuses.includes(body.status)) return json({ error: "Invalid registration status." }, 400);
    const id = decodeURIComponent(registrationMatch[1]);
    const row = await env.DB.prepare("SELECT * FROM business_registration_requests WHERE id=?").bind(id).first();
    if (!row) return json({ error: "Registration not found." }, 404);
    if (row.status !== "pending") return json({ error: "Already reviewed." }, 409);
    if (body.status === "approved") {
      const businessId = crypto.randomUUID();
      const slug = row.business_name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60)+"-"+businessId.slice(0,8);
      await env.DB.prepare("INSERT INTO businesses (id,name,slug,category_id,subcategory,business_type,description,phone,whatsapp,website,address,locality,taluka_id,source_name,verification_status,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'Nanded.Help registration','source_listed',1)")
        .bind(businessId,row.business_name,slug,row.category_id,row.service_name||null,row.business_type||"business",row.description||null,row.phone,row.whatsapp||null,row.website||null,row.address,row.locality||null,row.taluka_id||null).run();
      await env.DB.prepare("UPDATE business_registration_requests SET status='approved', reviewed_at=CURRENT_TIMESTAMP, created_business_id=? WHERE id=?").bind(businessId,id).run();
      await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"registration_approved","business",businessId,id).run();
      return json({ok:true,id,status:"approved",business_id:businessId});
    }
    await env.DB.prepare("UPDATE business_registration_requests SET status='rejected', reviewed_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();
    return json({ok:true,id,status:"rejected"});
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

  const dealerAccessMatch=path.match(/^\/api\/admin\/dealers\/([^/]+)\/access$/);
  if(dealerAccessMatch&&method==="POST"){
    const businessId=decodeURIComponent(dealerAccessMatch[1]), business=await env.DB.prepare("SELECT id,name,verification_status,active FROM businesses WHERE id=?").bind(businessId).first();
    if(!business||!business.active||business.verification_status!=="owner_verified")return json({error:"Dealer access फक्त active, owner-verified business साठी देता येईल."},409);
    const bytes=crypto.getRandomValues(new Uint8Array(32)),token=[...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
    await env.DB.prepare("UPDATE dealer_access_tokens SET active=0,revoked_at=CURRENT_TIMESTAMP WHERE business_id=? AND active=1").bind(businessId).run();
    await env.DB.prepare("INSERT INTO dealer_access_tokens (id,business_id,token_hash,active,expires_at) VALUES (?,?,?,1,datetime('now','+365 days'))").bind(crypto.randomUUID(),businessId,await sha256(token)).run();
    await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"dealer_access_created","business",businessId,"One-time dealer dashboard access issued").run();
    return json({ok:true,business_name:business.name,token,login_url:(env.PUBLIC_SITE_URL||"https://nanded.help")+"/dealer"});
  }
  if(dealerAccessMatch&&method==="DELETE"){const id=decodeURIComponent(dealerAccessMatch[1]);await env.DB.prepare("UPDATE dealer_access_tokens SET active=0,revoked_at=CURRENT_TIMESTAMP WHERE business_id=? AND active=1").bind(id).run();return json({ok:true,revoked:true});}
  return json({ error: "Not found." }, 404);
};


const dealerRoute=async(request,env,url)=>{
 if(!env.DB)return json({error:"Database unavailable."},503);const dealer=await dealerAuthorized(request,env);if(!dealer)return json({error:"Dealer login invalid, expired or revoked. Admin शी संपर्क करा."},401);
 const path=url.pathname,method=request.method;
 if(method==="GET"&&path==="/api/dealer/me")return json({business:{id:dealer.business_id,name:dealer.business_name}});
 if(method==="GET"&&path==="/api/dealer/bookings"){const rows=await env.DB.prepare("SELECT id,customer_name,customer_phone,service_requested,details,service_address,preferred_date,status,created_at,updated_at FROM booking_requests WHERE business_id=? ORDER BY created_at DESC LIMIT 200").bind(dealer.business_id).all();return json({bookings:rows.results||[]});}
 const match=path.match(/^\/api\/dealer\/bookings\/([^/]+)$/);
 if(method==="PATCH"&&match){const body=await readBody(request),allowed=["contacted","accepted","rejected","completed"];if(!body||!allowed.includes(body.status))return json({error:"Invalid booking status."},400);const id=decodeURIComponent(match[1]);const result=await env.DB.prepare("UPDATE booking_requests SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND business_id=?").bind(body.status,id,dealer.business_id).run();if(!result.meta?.changes)return json({error:"Inquiry सापडली नाही."},404);await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"dealer_booking_status_changed","booking",id,body.status).run();return json({ok:true,id,status:body.status});}
 return json({error:"Not found."},404);
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/admin/")) return adminRoute(request, env, url);
    if (url.pathname.startsWith("/api/dealer/")) return dealerRoute(request, env, url);
    if (url.pathname === "/api/health") {
      if (!env.DB) return json({ ok: false, database: "not_configured" }, 503);
      try {
        await env.DB.prepare("SELECT 1").first();
        return json({ ok: true, service: "nanded-help-api", database: "connected" });
      } catch {
        return json({ ok: false, database: "connection_failed" }, 503);
      }
    }

    if (url.pathname === "/api/business-registrations" && request.method === "POST") {
      if (!env.DB) return json({error:"Database unavailable."},503);
      if (!await enforceRateLimit(request,env,"registration",3,3600)) return json({error:"खूप प्रयत्न झाले. कृपया काही वेळाने पुन्हा प्रयत्न करा."},429);
      const b=await readBody(request), clean=v=>String(v||"").trim().slice(0,500);
      if (!b || b.privacy_consent!==true || !["business_name","category_id","phone","address","taluka_id"].every(k=>typeof b[k]==="string"&&b[k].trim())) return json({error:"कृपया आवश्यक माहिती भरा आणि Privacy Consent द्या."},400);
      const phone=clean(b.phone).replace(/[\s()-]/g,"");
      if (!/^\+?[0-9]{10,13}$/.test(phone)) return json({error:"वैध मोबाइल नंबर भरा."},400);
      try {
        const id=crypto.randomUUID();
        await env.DB.prepare("INSERT INTO business_registration_requests (id,business_name,category_id,business_type,service_name,phone,whatsapp,website,address,locality,taluka_id,description,owner_name,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')")
          .bind(id,clean(b.business_name),clean(b.category_id),b.business_type==="service"?"service":"business",clean(b.service_name),phone,clean(b.whatsapp),clean(b.website),clean(b.address),clean(b.locality),clean(b.taluka_id),clean(b.description),clean(b.owner_name)).run();
        await env.DB.prepare("UPDATE business_registration_requests SET privacy_consent_at=CURRENT_TIMESTAMP,privacy_version='2026-11-29' WHERE id=?").bind(id).run();
        return json({ok:true,id},201);
      } catch { return json({error:"नोंदणी जतन झाली नाही. Category आणि Taluka तपासा."},400); }
    }
    if (url.pathname === "/api/provider-claims" && request.method === "POST") {
      if (!env.DB) return json({error:"Database unavailable."},503);
      if (!await enforceRateLimit(request,env,"provider_claim",3,3600)) return json({error:"खूप प्रयत्न झाले. कृपया काही वेळाने पुन्हा प्रयत्न करा."},429);
      const b=await readBody(request);
      if (!b || b.privacy_consent!==true || !["business_id","claimant_name","phone"].every(k=>typeof b[k]==="string"&&b[k].trim())) return json({error:"कृपया आवश्यक माहिती भरा आणि Privacy Consent द्या."},400);
      const phone=b.phone.trim().replace(/[\\s()-]/g,"");
      if (!/^\\+?[0-9]{10,13}$/.test(phone)) return json({error:"वैध मोबाइल नंबर भरा."},400);
      const business=await env.DB.prepare("SELECT id FROM businesses WHERE id=? AND active=1 AND verification_status NOT IN ('rejected','closed')").bind(b.business_id).first();
      if(!business)return json({error:"Business listing उपलब्ध नाही."},404);
      const existing=await env.DB.prepare("SELECT id FROM provider_claims WHERE business_id=? AND phone=? AND status='pending'").bind(b.business_id,phone).first();
      if(existing)return json({error:"या नंबरवरून claim आधीच pending आहे."},409);
      const id=crypto.randomUUID();
      await env.DB.prepare("INSERT INTO provider_claims (id,business_id,claimant_name,phone,proof_note,status,privacy_consent_at,privacy_version) VALUES (?,?,?,?,?,'pending',CURRENT_TIMESTAMP,'2026-11-29')").bind(id,b.business_id,b.claimant_name.trim().slice(0,120),phone,String(b.proof_note||"").trim().slice(0,1000)).run();
      return json({ok:true,id,status:"pending"},201);
    }
    if (url.pathname === "/api/bookings" && request.method === "POST") {
      if (!env.DB) return json({error:"Database unavailable."},503);
      if (!await enforceRateLimit(request,env,"booking",5,3600)) return json({error:"खूप booking प्रयत्न झाले. कृपया काही वेळाने पुन्हा प्रयत्न करा."},429);
      const b=await readBody(request);
      if (!b || b.privacy_consent!==true || !["business_id","customer_name","customer_phone","service_requested"].every(k=>typeof b[k]==="string"&&b[k].trim())) return json({error:"कृपया आवश्यक माहिती भरा आणि Privacy Consent द्या."},400);
      const phone=b.customer_phone.trim().replace(/[\s()-]/g,"");
      if (!/^\+?[0-9]{10,13}$/.test(phone)) return json({error:"वैध मोबाइल नंबर भरा."},400);
      const found=await env.DB.prepare("SELECT id FROM businesses WHERE id=? AND active=1 AND verification_status NOT IN ('rejected','closed')").bind(b.business_id).first();
      if (!found) return json({error:"Provider उपलब्ध नाही."},404);
      const id=crypto.randomUUID(), booking={id,business_id:b.business_id,customer_name:b.customer_name.trim().slice(0,120),customer_phone:phone,service_requested:b.service_requested.trim().slice(0,160),details:String(b.details||"").trim().slice(0,1000),service_address:String(b.service_address||"").trim().slice(0,500),preferred_date:String(b.preferred_date||"").slice(0,10)||null};
      await env.DB.prepare("INSERT INTO booking_requests (id,business_id,customer_name,customer_phone,service_requested,details,service_address,preferred_date) VALUES (?,?,?,?,?,?,?,?)").bind(id,booking.business_id,booking.customer_name,booking.customer_phone,booking.service_requested,booking.details,booking.service_address,booking.preferred_date).run();
      await env.DB.prepare("UPDATE booking_requests SET privacy_consent_at=CURRENT_TIMESTAMP,privacy_version='2026-11-29' WHERE id=?").bind(id).run();
      return json({ok:true,id},201);
    }
    if (url.pathname === "/api/businesses") {
      if (!env.DB) return json({ error: "Database is not configured." }, 503);
      const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
      const category = (url.searchParams.get("category") || "").trim().slice(0, 80);
      const taluka = (url.searchParams.get("taluka") || "").trim().slice(0, 80);
      const type = (url.searchParams.get("type") || "").trim().slice(0, 40);
      const slug = (url.searchParams.get("slug") || "").trim().slice(0, 100);
      const limit = slug ? 1 : Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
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
      if (slug) { where.push("b.slug = ?"); binds.push(slug); }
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
