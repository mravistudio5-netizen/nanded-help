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



const safeHttpUrl = value => { try { const u=new URL(String(value||"").trim()); return ["http:","https:"].includes(u.protocol) && u.hostname.includes(".") && !u.username && !u.password ? u.href : ""; } catch { return ""; } };
const htmlEscape = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const xmlEscape = value => String(value ?? "").replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"}[c]));
const htmlPage = (title,description,canonical,body,schema="") => new Response(`<!doctype html><html lang="mr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${htmlEscape(title)}</title><meta name="description" content="${htmlEscape(description)}"><link rel="canonical" href="${htmlEscape(canonical)}"><meta property="og:type" content="website"><meta property="og:title" content="${htmlEscape(title)}"><meta property="og:description" content="${htmlEscape(description)}"><meta property="og:url" content="${htmlEscape(canonical)}"><meta name="theme-color" content="#202020"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap" rel="stylesheet"><style>body{margin:0;background:#faf9f7;color:#222;font-family:Poppins,'Noto Sans Devanagari',sans-serif}.wrap{max-width:1100px;margin:0 auto;padding:28px 20px}.top{display:flex;justify-content:space-between;align-items:center;padding:15px 20px;background:#fff;border-bottom:1px solid #eee}.top a{color:#222;text-decoration:none;font-weight:700}.hero{background:#202020;color:white;padding:38px 20px}.hero .wrap{padding-top:10px;padding-bottom:10px}.hero p{color:#ccc;line-height:1.7}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.card{background:white;border:1px solid #e9e5e1;border-radius:10px;padding:16px}.card h2{font-size:16px;margin:0 0 8px}.card p{font-size:12px;color:#666;line-height:1.7}.btn{display:inline-block;background:#f47721;color:white!important;padding:9px 12px;border-radius:6px;text-decoration:none;font-size:12px;margin:4px 5px 0 0}.muted{font-size:12px;color:#777;line-height:1.7}.foot{margin-top:30px;border-top:1px solid #eee;padding:20px;color:#777;font-size:12px}@media(max-width:700px){.grid{grid-template-columns:1fr}.wrap{padding:22px 14px}.hero{padding:26px 10px}}</style><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/responsive.css">${schema?'<script type="application/ld+json">'+schema+'</script>':""}</head><body><header class="top"><a href="/">NANDED.HELP</a><nav><a href="/directory.html">Business Directory</a> · <a href="/book.html">Book Service</a></nav></header>${body}<footer class="foot"><a href="/privacy.html">Privacy Policy</a> · <a href="/terms.html">Terms &amp; Conditions</a> · Nanded.Help</footer></body></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"public, max-age=300"}});
const statuses = ["source_listed","official_directory_listed","contact_checked","owner_verified","rejected","closed"];
const bookingStatuses = ["new","contacted","accepted","rejected","completed","cancelled"];
const claimStatuses = ["pending","approved","rejected"];
const registrationStatuses = ["pending","approved","rejected"];
const adminRoute = async (request, env, url) => {
  if (!env.DB) return json({ error: "Database unavailable." }, 503);
  if (!await enforceRateLimit(request,env,"admin_api",120,60)) return json({error:"Too many admin requests."},429);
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
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
    const offset = Math.min(Math.max(Number(url.searchParams.get("offset") || 0) || 0, 0), 1000000);
    const where = [];
    const binds = [];
    if (status && statuses.includes(status)) { where.push("b.verification_status=?"); binds.push(status); }
    if (q) { where.push("(b.name LIKE ? OR b.address LIKE ? OR b.locality LIKE ? OR b.phone LIKE ?)"); const term = "%" + q + "%"; binds.push(term, term, term, term); }
    const clause = where.length ? " WHERE " + where.join(" AND ") : "";
    const rows = await env.DB.prepare("SELECT b.*, c.name_en AS category, t.name_en AS taluka FROM businesses b LEFT JOIN categories c ON c.id=b.category_id LEFT JOIN talukas t ON t.id=b.taluka_id" + clause + " ORDER BY b.updated_at DESC LIMIT ? OFFSET ?").bind(...binds, limit, offset).all();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM businesses b" + clause).bind(...binds).first();
    const total = Number(count?.total || 0);
    return json({ businesses: rows.results || [], total, limit, offset, has_more: offset + (rows.results || []).length < total });
  }
  const businessMatch = path.match(/^\/api\/admin\/businesses\/([^/]+)$/);
  if (method === "PATCH" && businessMatch) {
    const body = await readBody(request);
    if (!body || !statuses.includes(body.verification_status)) return json({ error: "Invalid verification status." }, 400);
    if (body.verification_status === "owner_verified") return json({ error: "Owner Verified status फक्त approved owner claim नंतरच दिला जाऊ शकतो." }, 409);
    const id = decodeURIComponent(businessMatch[1]);
    const current = await env.DB.prepare("SELECT verification_status,active FROM businesses WHERE id=?").bind(id).first();
    if (!current) return json({ error: "Business not found." }, 404);
    const next = body.verification_status;
    const terminal = ["rejected","closed"].includes(current.verification_status);
    if (current.verification_status === "owner_verified" && ["source_listed","official_directory_listed","contact_checked"].includes(next)) {
      return json({ error: "Owner Verified status downgrade करण्यासाठी approved claim review प्रक्रिया आवश्यक आहे." }, 409);
    }
    if (terminal && !["source_listed","rejected","closed"].includes(next)) {
      return json({ error: "Rejected किंवा Closed listing फक्त Source Listed म्हणून restore करता येईल." }, 409);
    }
    const active = ["rejected","closed"].includes(next) ? 0 : 1;
    const result = await env.DB.prepare("UPDATE businesses SET verification_status=?, active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(next, active, id).run();
    if (!result.meta?.changes) return json({ error: "Business not found." }, 404);
    await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"business_status_changed","business",id,body.note || body.verification_status).run();
    return json({ ok: true, id, verification_status: body.verification_status, active });
  }

  if (method === "GET" && path === "/api/admin/registrations") {
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
    const offset = Math.min(Math.max(Number(url.searchParams.get("offset") || 0) || 0, 0), 1000000);
    const rows = await env.DB.prepare("SELECT * FROM business_registration_requests WHERE status = 'pending' ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(limit, offset).all();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM business_registration_requests WHERE status = 'pending'").first();
    const total = Number(count?.total || 0);
    return json({ registrations: rows.results || [], total, limit, offset, has_more: offset + (rows.results || []).length < total });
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
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
    const offset = Math.min(Math.max(Number(url.searchParams.get("offset") || 0) || 0, 0), 1000000);
    const rows = await env.DB.prepare("SELECT pc.*, b.name AS business_name FROM provider_claims pc LEFT JOIN businesses b ON b.id=pc.business_id ORDER BY pc.created_at DESC LIMIT ? OFFSET ?").bind(limit, offset).all();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM provider_claims").first();
    const total = Number(count?.total || 0);
    return json({ claims: rows.results || [], total, limit, offset, has_more: offset + (rows.results || []).length < total });
  }
  const claimMatch = path.match(/^\/api\/admin\/claims\/([^/]+)$/);
  if (method === "PATCH" && claimMatch) {
    const body = await readBody(request);
    if (!body || !claimStatuses.includes(body.status) || body.status === "pending") return json({ error: "Invalid claim status." }, 400);
    const id = decodeURIComponent(claimMatch[1]);
    const claim = await env.DB.prepare("SELECT id,business_id,status FROM provider_claims WHERE id=?").bind(id).first();
    if (!claim) return json({ error: "Claim not found." }, 404);
    if (claim.status !== "pending") return json({ error: "This claim has already been reviewed." }, 409);
    if (body.status === "approved") {
      const business = await env.DB.prepare("SELECT id,active FROM businesses WHERE id=?").bind(claim.business_id).first();
      if (!business || !business.active) return json({ error: "Business is unavailable; claim cannot be approved." }, 409);
    }
    const result = await env.DB.prepare("UPDATE provider_claims SET status=?, reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(body.status,id).run();
    if (!result.meta?.changes) return json({ error: "This claim has already been reviewed." }, 409);
    if (body.status === "approved") {
      await env.DB.prepare("UPDATE businesses SET verification_status='owner_verified', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(claim.business_id).run();
    }
    await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"claim_reviewed","provider_claim",id,body.status).run();
    return json({ ok: true, id, status: body.status });
  }
  if (method === "GET" && path === "/api/admin/bookings") {
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
    const offset = Math.min(Math.max(Number(url.searchParams.get("offset") || 0) || 0, 0), 1000000);
    const rows = await env.DB.prepare("SELECT br.*, b.name AS business_name FROM booking_requests br JOIN businesses b ON b.id=br.business_id ORDER BY br.created_at DESC LIMIT ? OFFSET ?").bind(limit, offset).all();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM booking_requests").first();
    const total = Number(count?.total || 0);
    return json({ bookings: rows.results || [], total, limit, offset, has_more: offset + (rows.results || []).length < total });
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

  if (method === "POST" && path === "/api/admin/business-import") {
    const body=await readBody(request), rows=body?.rows;
    if(!Array.isArray(rows)||!rows.length||rows.length>100)return json({error:"एकावेळी 1 ते 100 CSV rows import करा."},400);
    let imported=0,duplicates=0,invalid=0;
    for(const row of rows){
      const name=String(row.name||"").trim().slice(0,150),category=String(row.category_id||"").trim(),taluka=String(row.taluka_id||"").trim(),address=String(row.address||"").trim().slice(0,500);
      if(!name||!category||!taluka||!address){invalid++;continue;}
      const phone=String(row.phone||"").trim().replace(/[\s()-]/g,""),whatsapp=String(row.whatsapp||"").trim().replace(/[\s()-]/g,"");
      if((phone&&!/^\+?[0-9]{10,13}$/.test(phone))||(whatsapp&&!/^\+?[0-9]{10,15}$/.test(whatsapp))){invalid++;continue;}
      const websiteRaw=String(row.website||"").trim(),sourceUrlRaw=String(row.source_url||"").trim();
      if((websiteRaw&&!safeHttpUrl(websiteRaw))||(sourceUrlRaw&&!safeHttpUrl(sourceUrlRaw))){invalid++;continue;}
      const duplicate=phone?await env.DB.prepare("SELECT id FROM businesses WHERE phone=? LIMIT 1").bind(phone).first():await env.DB.prepare("SELECT id FROM businesses WHERE lower(name)=lower(?) AND lower(COALESCE(address,''))=lower(?) LIMIT 1").bind(name,address).first();
      if(duplicate){duplicates++;continue;}
      const id=crypto.randomUUID(),slug=name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,55)+"-"+id.slice(0,8);
      try{
        await env.DB.prepare("INSERT INTO businesses (id,name,slug,category_id,subcategory,business_type,description,phone,whatsapp,website,address,locality,taluka_id,source_name,source_url,source_checked_at,verification_status,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'source_listed',1)")
          .bind(id,name,slug,category,String(row.subcategory||"").slice(0,120)||null,row.business_type==="service"?"service":"business",String(row.description||"").slice(0,1000)||null,phone||null,whatsapp||null,safeHttpUrl(row.website)||null,address,String(row.locality||"").slice(0,120)||null,taluka,String(row.source_name||"Admin CSV import").slice(0,120),safeHttpUrl(row.source_url)||null,String(row.source_checked_at||new Date().toISOString().slice(0,10)).slice(0,10)).run();
        imported++;
      }catch{invalid++;}
    }
    await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"business_csv_import","business",null,JSON.stringify({imported,duplicates,invalid})).run();
    return json({ok:true,imported,duplicates,invalid});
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
 if(!env.DB)return json({error:"Database unavailable."},503);if(!await enforceRateLimit(request,env,"dealer_api",120,60))return json({error:"Too many dealer requests."},429);const dealer=await dealerAuthorized(request,env);if(!dealer)return json({error:"Dealer login invalid, expired or revoked. Admin शी संपर्क करा."},401);
 const path=url.pathname,method=request.method;
 if(method==="GET"&&path==="/api/dealer/me")return json({business:{id:dealer.business_id,name:dealer.business_name}});
 if(method==="GET"&&path==="/api/dealer/profile"){
  const p=await env.DB.prepare("SELECT id,name,slug,description,profile_logo,cover_image,gallery_json,services_json FROM businesses WHERE id=?").bind(dealer.business_id).first();
  if(!p)return json({error:"Business profile not found."},404);
  let gallery=[],services=[];try{gallery=JSON.parse(p.gallery_json||"[]")}catch{}try{services=JSON.parse(p.services_json||"[]")}catch{}
  return json({profile:{...p,gallery,services}});
 }
 if(method==="PUT"&&path==="/api/dealer/profile"){
  const len=Number(request.headers.get("Content-Length")||0);if(len>900000)return json({error:"Images एकूण 850 KB पेक्षा कमी ठेवा."},413);
  const b=await readBody(request);if(!b||typeof b!=="object")return json({error:"Invalid profile data."},400);
  const validImage=(v,max)=>v===""||v===null||(typeof v==="string"&&v.length<=max&&/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v));
  const logo=b.profile_logo||"",cover=b.cover_image||"",gallery=Array.isArray(b.gallery)?b.gallery:[];
  if(!validImage(logo,125000)||!validImage(cover,220000)||gallery.length>4||!gallery.every(x=>validImage(x,180000)))return json({error:"JPG, PNG किंवा WebP images योग्य size मध्ये निवडा."},400);
  if([logo,cover,...gallery].reduce((n,x)=>n+(x?.length||0),0)>850000)return json({error:"सर्व images मिळून 850 KB पेक्षा कमी ठेवा."},413);
  const desc=String(b.description||"").trim().slice(0,1400);
  const services=(Array.isArray(b.services)?b.services:[]).slice(0,12).map(x=>({name:String(x?.name||"").trim().slice(0,90),description:String(x?.description||"").trim().slice(0,220),price:String(x?.price||"").trim().slice(0,40)})).filter(x=>x.name);
  await env.DB.prepare("UPDATE businesses SET description=?,profile_logo=?,cover_image=?,gallery_json=?,services_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(desc,logo,cover,JSON.stringify(gallery),JSON.stringify(services),dealer.business_id).run();
  await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"dealer_profile_updated","business",dealer.business_id,"Mini website content updated").run();
  return json({ok:true});
 }
 if(method==="GET"&&path==="/api/dealer/bookings"){const rows=await env.DB.prepare("SELECT id,customer_name,customer_phone,service_requested,details,service_address,preferred_date,status,created_at,updated_at FROM booking_requests WHERE business_id=? ORDER BY created_at DESC LIMIT 200").bind(dealer.business_id).all();return json({bookings:rows.results||[]});}
 const match=path.match(/^\/api\/dealer\/bookings\/([^/]+)$/);
 if(method==="PATCH"&&match){
  const body=await readBody(request),id=decodeURIComponent(match[1]);
  if(!body||!["contacted","accepted","rejected","completed"].includes(body.status))return json({error:"Invalid booking status."},400);
  const current=await env.DB.prepare("SELECT status FROM booking_requests WHERE id=? AND business_id=?").bind(id,dealer.business_id).first();
  if(!current)return json({error:"Inquiry सापडली नाही."},404);
  const transitions={new:["contacted","accepted","rejected"],contacted:["accepted","rejected","completed"],accepted:["completed"],rejected:[],completed:[],cancelled:[]};
  if(!(transitions[current.status]||[]).includes(body.status))return json({error:"या Inquiry चा सध्याचा status बदलता येणार नाही."},409);
  const result=await env.DB.prepare("UPDATE booking_requests SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND business_id=? AND status=?").bind(body.status,id,dealer.business_id,current.status).run();
  if(!result.meta?.changes)return json({error:"Inquiry status बदलला आहे. Refresh करून पुन्हा तपासा."},409);
  await env.DB.prepare("INSERT INTO admin_audit_log (id,action,entity_type,entity_id,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),"dealer_booking_status_changed","booking",id,body.status).run();
  return json({ok:true,id,status:body.status});
 }
 return json({error:"Not found."},404);
};

export default {
  async scheduled(controller, env, ctx) {
    if (!env.DB) {
      console.error("Retention cleanup skipped: D1 database unavailable.");
      return;
    }
    ctx.waitUntil((async () => {
      const statements = [
        env.DB.prepare("DELETE FROM booking_requests WHERE status IN ('completed','rejected') AND updated_at < datetime('now','-12 months')"),
        env.DB.prepare("DELETE FROM business_registration_requests WHERE status IN ('approved','rejected') AND reviewed_at IS NOT NULL AND reviewed_at < datetime('now','-12 months')"),
        env.DB.prepare("DELETE FROM provider_claims WHERE status IN ('approved','rejected') AND reviewed_at IS NOT NULL AND reviewed_at < datetime('now','-12 months')"),
        env.DB.prepare("DELETE FROM dealer_access_tokens WHERE (expires_at IS NOT NULL AND expires_at < datetime('now','-90 days')) OR (revoked_at IS NOT NULL AND revoked_at < datetime('now','-90 days'))"),
        env.DB.prepare("DELETE FROM api_rate_limits WHERE window_start < unixepoch('now','-30 days')"),
        env.DB.prepare("DELETE FROM admin_audit_log WHERE created_at < datetime('now','-12 months')")
      ];
      try {
        const results = await env.DB.batch(statements);
        const deleted = results.reduce((sum, result) => sum + (result.meta?.changes || 0), 0);
        console.log("Retention cleanup completed.", { deleted });
      } catch (error) {
        console.error("Retention cleanup failed.", error);
      }
    })());
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/dealer" || url.pathname === "/dealer/") return env.ASSETS.fetch(new Request(new URL("/dealer.html",url),{headers:request.headers}));
    if (url.pathname === "/admin" || url.pathname === "/admin/") return env.ASSETS.fetch(new Request(new URL("/admin.html",url),{headers:request.headers}));
    if (url.pathname === "/sitemap.xml" && env.DB) {
      const [businesses,categories,talukas]=await Promise.all([
        env.DB.prepare("SELECT slug,updated_at FROM businesses WHERE active=1 AND slug IS NOT NULL AND verification_status NOT IN ('rejected','closed') ORDER BY name").all(),
        env.DB.prepare("SELECT id FROM categories WHERE active=1 ORDER BY name_en").all(),
        env.DB.prepare("SELECT id FROM talukas WHERE active=1 ORDER BY name_en").all()
      ]);
      const base="https://nanded.help";
      const urls=[["/", "daily"],["/directory.html","daily"],["/book.html","weekly"],["/privacy.html","monthly"],["/terms.html","monthly"],...(categories.results||[]).map(x=>["/category/"+encodeURIComponent(x.id),"weekly"]),...(talukas.results||[]).map(x=>["/taluka/"+encodeURIComponent(x.id),"weekly"]),...(businesses.results||[]).map(x=>["/business/"+encodeURIComponent(x.slug),"weekly",x.updated_at])];
      const body='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(([path,freq,last])=>'<url><loc>'+xmlEscape(base+path)+'</loc><changefreq>'+freq+'</changefreq>'+(last?'<lastmod>'+xmlEscape(String(last).slice(0,10))+'</lastmod>':'')+'</url>').join("")+'</urlset>';
      return new Response(body,{headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=3600"}});
    }
    if (url.pathname.startsWith("/business/") && env.DB) {
      const slug=decodeURIComponent(url.pathname.slice(10)).slice(0,120);
      const b=await env.DB.prepare("SELECT b.*,c.name_en AS category,t.name_en AS taluka FROM businesses b LEFT JOIN categories c ON c.id=b.category_id LEFT JOIN talukas t ON t.id=b.taluka_id WHERE b.slug=? AND b.active=1 AND b.verification_status NOT IN ('rejected','closed')").bind(slug).first();
      if(!b)return new Response("Business not found",{status:404});
      const title=b.name+" | "+(b.category||"Business")+" in "+(b.taluka||"Nanded")+" | Nanded.Help";
      const description=(b.description||b.subcategory||b.category||"Local business")+" in "+(b.locality||b.taluka||"Nanded")+". Services and contact on Nanded.Help.";
      const canonical="https://nanded.help/business/"+encodeURIComponent(b.slug),websiteHref=safeHttpUrl(b.website);
      const safeImg=v=>typeof v==="string"&&v.length<=220000&&/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v)?v:"";
      const logo=safeImg(b.profile_logo),cover=safeImg(b.cover_image);
      let gallery=[],services=[];try{gallery=JSON.parse(b.gallery_json||"[]")}catch{}try{services=JSON.parse(b.services_json||"[]")}catch{}
      gallery=Array.isArray(gallery)?gallery.map(safeImg).filter(Boolean).slice(0,4):[];
      services=Array.isArray(services)?services.filter(x=>x&&typeof x.name==="string").slice(0,12):[];
      const actions=(b.phone?'<a class="btn main" href="tel:'+htmlEscape(b.phone)+'">Call Now</a>':'')+(b.whatsapp?'<a class="btn" target="_blank" rel="noopener" href="https://wa.me/'+htmlEscape(String(b.whatsapp).replace(/\D/g,""))+'">WhatsApp</a>':'')+(websiteHref?'<a class="btn" target="_blank" rel="noopener noreferrer" href="'+htmlEscape(websiteHref)+'">Website</a>':'');
      const serviceHtml=services.map(x=>'<article class="svc"><h3>'+htmlEscape(x.name)+'</h3>'+(x.description?'<p>'+htmlEscape(x.description)+'</p>':'')+(x.price?'<b>'+htmlEscape(x.price)+'</b>':'')+'</article>').join("");
      const galleryHtml=gallery.map((x,i)=>'<img loading="lazy" src="'+x+'" alt="'+htmlEscape(b.name)+' photo '+(i+1)+'">').join("");
      const profileCss=`
      .mini{background:#fff;color:#171717;font-family:Poppins,"Noto Sans Devanagari",sans-serif}.mini *{box-sizing:border-box}
      .mini .cover{height:300px;background:linear-gradient(110deg,#171717,#333);position:relative;display:flex;align-items:end;overflow:hidden;color:#fff}
      .mini .cover>img.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.42}.mini .cover:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#080808dd,#08080855)}
      .mini .intro{position:relative;z-index:1;max-width:1100px;width:100%;margin:auto;padding:35px 22px;display:flex;align-items:center;gap:20px}
      .mini .logo{width:100px;height:100px;object-fit:cover;border-radius:20px;border:4px solid #fff;background:#fff;box-shadow:0 12px 28px #0005}
      .mini .eyebrow{color:#ffb078;font-size:11px;font-weight:700;letter-spacing:.12em}.mini h1{font-size:clamp(28px,5vw,44px);color:#fff;margin:8px 0}.mini .subtitle{color:#eee;margin:0}
      .mini main{max-width:1100px;margin:auto;padding:28px 22px 55px}.mini .actions{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:24px}
      .mini .btn{display:inline-flex;padding:12px 18px;border:1px solid #e96812;border-radius:10px;text-decoration:none;color:#a8440b;background:#fff7f1;font-weight:700}.mini .btn.main{background:linear-gradient(145deg,#f47b25,#d9570b);color:#fff;box-shadow:0 4px 0 #a84008}
      .mini .columns{display:grid;grid-template-columns:1.2fr .8fr;gap:16px}.mini .panel,.mini .svc{background:rgba(255,255,255,.88);border:1px solid #f0dfd3;border-radius:18px;padding:21px;box-shadow:8px 9px 22px #1717170a,-5px -5px 15px #fff;backdrop-filter:blur(12px)}
      .mini h2{font-size:20px;color:#171717;margin:0 0 12px}.mini p{color:#4d4d4d;line-height:1.8}.mini .contact{padding:11px 13px;margin:8px 0;background:#fff8f3;border:1px solid #f4e2d5;border-radius:10px;color:#333}.mini .contact b{display:block;color:#b84908;font-size:11px}
      .mini .services{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px}.mini .svc h3{margin:0;color:#171717;font-size:15px}.mini .svc p{font-size:13px;margin:8px 0}.mini .svc b{color:#d9570b}
      .mini .gallery{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:14px}.mini .gallery img{width:100%;height:175px;object-fit:cover;border-radius:14px;border:1px solid #eee;box-shadow:0 8px 20px #0001}
      .mini .muted{color:#666;font-size:12px;margin-top:18px}.mini .manage{padding:14px;border-radius:12px;background:#fff5ed;color:#8c3d12;font-size:12px;margin-top:22px}
      @media(max-width:700px){.mini .cover{height:280px}.mini .intro{align-items:flex-start;flex-direction:column;padding:25px 17px}.mini .logo{width:78px;height:78px}.mini main{padding:20px 14px 40px}.mini .columns{grid-template-columns:1fr}.mini .services{grid-template-columns:1fr 1fr}.mini .gallery{grid-template-columns:1fr 1fr}.mini .gallery img{height:135px}}
      .mini .btn{color:#a8440b!important;background:#fff7f1!important;border:1px solid #e96812!important;text-shadow:none!important;opacity:1!important}
      .mini .btn.main{color:#fff!important;background:linear-gradient(145deg,#f47b25,#d9570b)!important;border-color:#d9570b!important}
      .mini .manage{color:#8c3d12!important;background:#fff1e6!important}
      .mini .muted{color:#626262!important}
      .mini .panel,.mini .svc{color:#222!important;background:#fff!important}
      .mini .panel h2,.mini .svc h3{color:#171717!important}
      .mini .panel p,.mini .svc p{color:#4d4d4d!important}
      .mini .contact{color:#333!important;background:#fff8f3!important}
      .mini .contact b,.mini .svc b{color:#a8440b!important}
      .mini .eyebrow{color:#ffb078!important}
      .mini .subtitle{color:#f4f4f4!important}
      `;
      const body='<style>'+profileCss+'</style><div class="mini"><section class="cover">'+(cover?'<img class="bg" src="'+cover+'" alt="">':'')+'<div class="intro">'+(logo?'<img class="logo" src="'+logo+'" alt="'+htmlEscape(b.name)+' logo">':'')+'<div><div class="eyebrow">NANDED DISTRICT · BUSINESS PROFILE</div><h1>'+htmlEscape(b.name)+'</h1><p class="subtitle">'+htmlEscape(b.category||"Local Business")+' · '+htmlEscape(b.taluka||"Nanded")+'</p></div></div></section><main><div class="actions">'+actions+'</div><div class="columns"><section class="panel"><h2>About the Business</h2><p>'+htmlEscape(b.description||b.subcategory||"Welcome to "+b.name+". Contact us for more information.")+'</p><div class="muted">Listing status: '+htmlEscape(b.verification_status.replace(/_/g," "))+'</div></section><aside class="panel"><h2>Contact & Location</h2><div class="contact"><b>Address</b>'+htmlEscape(b.address||"Address not listed")+'</div>'+(b.phone?'<div class="contact"><b>Phone</b>'+htmlEscape(b.phone)+'</div>':'')+(websiteHref?'<div class="contact"><b>Website</b>'+htmlEscape(websiteHref.replace(/^https?:\/\//,""))+'</div>':'')+'</aside></div>'+(services.length?'<section style="margin-top:28px"><h2>Our Services & Products</h2><div class="services">'+serviceHtml+'</div></section>':'')+(galleryHtml?'<section style="margin-top:28px"><h2>Shop Photos & Gallery</h2><div class="gallery">'+galleryHtml+'</div></section>':'')+'<div class="manage">व्यवसाय मालक Dealer Dashboard मधून Logo, Cover Photo, Gallery आणि Services स्वतः update करू शकतात.</div><p class="muted">Public-source information may change. Confirm details directly with the business.</p><p><a class="btn" href="/claim.html">Claim this listing</a> <a class="btn" href="/directory.html">Back to directory</a></p></main></div>';
      const schema=JSON.stringify({"@context":"https://schema.org","@type":"LocalBusiness","name":b.name,"description":description,"url":canonical,"telephone":b.phone||undefined,"image":gallery.length?gallery:logo||undefined,"address":b.address?{"@type":"PostalAddress","streetAddress":b.address,"addressLocality":b.locality||b.taluka||"Nanded","addressRegion":"Maharashtra","addressCountry":"IN"}:undefined}).replace(/</g,"\\u003c");
      return htmlPage(title,description,canonical,body,schema);
    }
    if ((url.pathname.startsWith("/category/")||url.pathname.startsWith("/taluka/")) && env.DB) {
      const isCategory=url.pathname.startsWith("/category/"),id=decodeURIComponent(url.pathname.slice(isCategory?10:8)).slice(0,100);
      const entity=isCategory?await env.DB.prepare("SELECT id,name_en AS name FROM categories WHERE id=? AND active=1").bind(id).first():await env.DB.prepare("SELECT id,name_en AS name FROM talukas WHERE id=? AND active=1").bind(id).first();
      if(!entity)return new Response("Page not found",{status:404});
      const sql=isCategory?"SELECT b.name,b.slug,b.description,b.address,b.phone,b.verification_status,t.name_en AS taluka FROM businesses b LEFT JOIN talukas t ON t.id=b.taluka_id WHERE b.category_id=? AND b.active=1 AND b.verification_status NOT IN ('rejected','closed') ORDER BY b.name LIMIT 100":"SELECT b.name,b.slug,b.description,b.address,b.phone,b.verification_status,t.name_en AS taluka FROM businesses b LEFT JOIN talukas t ON t.id=b.taluka_id WHERE b.taluka_id=? AND b.active=1 AND b.verification_status NOT IN ('rejected','closed') ORDER BY b.name LIMIT 100";
      const rows=await env.DB.prepare(sql).bind(id).all(),kind=isCategory?"Businesses":"Businesses and services",title=entity.name+" "+kind+" | Nanded.Help",description=entity.name+" मधील businesses, shops आणि service providers शोधा. Nanded.Help local directory.";
      const canonical="https://nanded.help/"+(isCategory?"category/":"taluka/")+encodeURIComponent(id);
      const cards=(rows.results||[]).map(b=>'<article class="card"><h2><a href="/business/'+encodeURIComponent(b.slug)+'">'+htmlEscape(b.name)+'</a></h2><p>'+htmlEscape(b.taluka||entity.name)+' · '+htmlEscape(b.address||"Address not listed")+'</p><p class="muted">'+htmlEscape(b.verification_status.replace(/_/g," "))+'</p><a class="btn" href="/business/'+encodeURIComponent(b.slug)+'">View details</a>'+(b.phone?'<a class="btn" href="tel:'+htmlEscape(b.phone)+'">Call</a>':'')+'</article>').join("");
      const body='<section class="hero"><div class="wrap"><p>NANDED DISTRICT · LOCAL DISCOVERY</p><h1>'+htmlEscape(entity.name)+' '+kind+'</h1><p>'+htmlEscape(description)+'</p></div></section><main class="wrap"><h2>Available listings</h2><div class="grid">'+(cards||'<p class="muted">या विभागात सध्या listing उपलब्ध नाही.</p>')+'</div></main>';
      return htmlPage(title,description,canonical,body);
    }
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
      let website="";
      if(clean(b.website)){
        const rawWebsite=clean(b.website);
        const candidate=/^https?:\/\//i.test(rawWebsite)?rawWebsite:"https://"+rawWebsite;
        try{
          const parsed=new URL(candidate);
          if(!/^([a-z0-9-]+\.)+[a-z]{2,63}$/i.test(parsed.hostname)||parsed.username||parsed.password) throw new Error("invalid");
          website=parsed.href;
        }catch{return json({error:"Website फक्त example.com किंवा www.example.com या format मध्ये भरा."},400);}
      }
      try {
        const id=crypto.randomUUID();
        await env.DB.prepare("INSERT INTO business_registration_requests (id,business_name,category_id,business_type,service_name,phone,whatsapp,website,address,locality,taluka_id,description,owner_name,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')")
          .bind(id,clean(b.business_name),clean(b.category_id),b.business_type==="service"?"service":"business",clean(b.service_name),phone,clean(b.whatsapp),website,clean(b.address),clean(b.locality),clean(b.taluka_id),clean(b.description),clean(b.owner_name)).run();
        await env.DB.prepare("UPDATE business_registration_requests SET privacy_consent_at=CURRENT_TIMESTAMP,privacy_version='2026-11-29' WHERE id=?").bind(id).run();
        return json({ok:true,id},201);
      } catch { return json({error:"नोंदणी जतन झाली नाही. Category आणि Taluka तपासा."},400); }
    }
    if (url.pathname === "/api/provider-claims" && request.method === "POST") {
      if (!env.DB) return json({error:"Database unavailable."},503);
      if (!await enforceRateLimit(request,env,"provider_claim",3,3600)) return json({error:"खूप प्रयत्न झाले. कृपया काही वेळाने पुन्हा प्रयत्न करा."},429);
      const b=await readBody(request);
      if (!b || b.privacy_consent!==true || !["business_id","claimant_name","phone"].every(k=>typeof b[k]==="string"&&b[k].trim())) return json({error:"कृपया आवश्यक माहिती भरा आणि Privacy Consent द्या."},400);
      const phone=b.phone.trim().replace(/[\s()-]/g,"");
      if (!/^\+?[0-9]{10,13}$/.test(phone)) return json({error:"वैध मोबाइल नंबर भरा."},400);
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
      const status = (url.searchParams.get("status") || "").trim().slice(0, 40);
      const slug = (url.searchParams.get("slug") || "").trim().slice(0, 100);
      const limit = slug ? 1 : Math.min(Math.max(Number(url.searchParams.get("limit") || 50) || 50, 1), 100);
      const offset = slug ? 0 : Math.min(Math.max(Number(url.searchParams.get("offset") || 0) || 0, 0), 1000000);
      const where = ["b.active = 1", "b.verification_status NOT IN ('rejected','closed')"];
      const binds = [];
      if (status && ["source_listed","official_directory_listed","contact_checked","owner_verified"].includes(status)) { where.push("b.verification_status = ?"); binds.push(status); }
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
        const countSql = `SELECT COUNT(*) AS total FROM businesses b LEFT JOIN categories c ON c.id=b.category_id LEFT JOIN talukas t ON t.id=b.taluka_id WHERE ${where.join(" AND ")}`;
        const count = await env.DB.prepare(countSql).bind(...binds).first();
        let serviceCategories = [];
        if (type === "service") {
          const categoryRows = await env.DB.prepare("SELECT DISTINCT c.name_en AS name FROM businesses b JOIN categories c ON c.id=b.category_id WHERE b.active=1 AND b.business_type='service' AND b.verification_status NOT IN ('rejected','closed') ORDER BY c.name_en").all();
          serviceCategories = (categoryRows.results || []).map(row => row.name).filter(Boolean);
        }
        const categoryRows = await env.DB.prepare("SELECT DISTINCT c.name_en AS name FROM businesses b JOIN categories c ON c.id=b.category_id WHERE b.active=1 AND b.verification_status NOT IN ('rejected','closed') ORDER BY c.name_en").all();
        const categories = (categoryRows.results || []).map(row => row.name).filter(Boolean);
        const publicBusinesses=(result.results||[]).map(row=>({...row,website:safeHttpUrl(row.website),source_url:safeHttpUrl(row.source_url),google_maps_url:safeHttpUrl(row.google_maps_url)}));
        return json({ businesses: publicBusinesses, total: count?.total || 0, limit, offset, has_more: offset + publicBusinesses.length < (count?.total || 0), categories, ...(type === "service" ? { service_categories: serviceCategories } : {}) }, 200, {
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
