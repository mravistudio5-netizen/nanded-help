const base = process.env.BASE_URL || "https://nanded-help.mravistudio5.workers.dev";
const adminToken = process.env.NANDED_ADMIN_TOKEN;
const marker = process.env.QA_MARKER;
if (!adminToken || !marker) throw new Error("Missing required QA environment variables");

const headers = { "Content-Type": "application/json" };
const adminHeaders = { ...headers, Authorization: "Bearer " + adminToken };
const checks = [];
async function request(path, options = {}, expected = 200) {
  const response = await fetch(base + path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const bodyText = await response.text();
  let body;
  try { body = JSON.parse(bodyText); } catch { body = bodyText; }
  if (response.status !== expected) {
    throw new Error(path + " expected HTTP " + expected + " but got " + response.status + ": " + String(bodyText).slice(0, 400));
  }
  checks.push({ path, status: response.status });
  return body;
}
const post = (body, auth = false) => ({ method: "POST", headers: auth ? adminHeaders : headers, body: JSON.stringify(body) });
const patch = (body) => ({ method: "PATCH", headers: adminHeaders, body: JSON.stringify(body) });

let businessId, registrationId, claimId, bookingId, dealerToken;
try {
  for (const path of ["/", "/directory.html", "/book.html", "/register.html", "/claim.html", "/privacy.html", "/terms.html", "/admin", "/dealer", "/robots.txt", "/sitemap.xml"]) {
    await request(path, {}, 200);
  }

  const registration = await request("/api/business-registrations", post({
    business_name: "Nanded Help QA " + marker,
    owner_name: "Automated QA",
    category_id: "home-repair",
    business_type: "service",
    service_name: "QA test service",
    phone: "9999999999",
    address: "Temporary automated QA listing",
    locality: "Nanded",
    taluka_id: "nanded",
    description: "Temporary automated end-to-end test listing " + marker,
    privacy_consent: true
  }), 201);
  registrationId = registration.id;
  if (!registrationId) throw new Error("Registration response did not include an id");
  checks.push({ step: "registration submitted", id: registrationId });

  const approved = await request("/api/admin/registrations/" + encodeURIComponent(registrationId), patch({ status: "approved" }), 200);
  businessId = approved.business_id;
  if (!businessId) throw new Error("Admin approval did not create a business");
  const listed = await request("/api/businesses?limit=100");
  const business = (listed.businesses || []).find(x => x.id === businessId);
  if (!business || business.verification_status !== "source_listed") throw new Error("Approved registration was not published as source_listed");
  await request("/business/" + encodeURIComponent(business.slug), {}, 200);
  checks.push({ step: "registration approved and profile published", businessId });

  await request("/api/admin/businesses/" + encodeURIComponent(businessId), patch({ verification_status: "owner_verified" }), 409);
  const stillUnverified = await request("/api/admin/businesses?limit=200", { headers: adminHeaders });
  const beforeClaimApproval = (stillUnverified.businesses || []).find(x => x.id === businessId);
  if (!beforeClaimApproval || beforeClaimApproval.verification_status !== "source_listed") throw new Error("Direct owner verification bypass was not blocked");
  checks.push({ step: "direct owner verification blocked before claim approval" });

  const claim = await request("/api/provider-claims", post({
    business_id: businessId,
    claimant_name: "Automated QA Owner",
    phone: "9999999998",
    proof_note: "Automated test only " + marker,
    privacy_consent: true
  }), 201);
  claimId = claim.id;
  if (!claimId || claim.status !== "pending") throw new Error("Claim was not created as pending");

  await request("/api/admin/claims/" + encodeURIComponent(claimId), patch({ status: "approved" }), 200);
  const adminBusinesses = await request("/api/admin/businesses?limit=200", { headers: adminHeaders });
  const verified = (adminBusinesses.businesses || []).find(x => x.id === businessId);
  if (!verified || verified.verification_status !== "owner_verified") throw new Error("Approved owner claim did not set owner_verified");
  await request("/api/admin/businesses/" + encodeURIComponent(businessId), patch({ verification_status: "contact_checked" }), 409);
  const afterDowngradeAttempt = await request("/api/admin/businesses?limit=200", { headers: adminHeaders }, 200);
  const stillOwnerVerified = (afterDowngradeAttempt.businesses || []).find(x => x.id === businessId);
  if (!stillOwnerVerified || stillOwnerVerified.verification_status !== "owner_verified") throw new Error("Owner-verified business status downgrade was not blocked");
  checks.push({ step: "owner-verified status downgrade blocked" });
  checks.push({ step: "owner claim approved", claimId });

  const dealer = await request("/api/admin/dealers/" + encodeURIComponent(businessId) + "/access", post({}, true), 200);
  dealerToken = dealer.token;
  if (!dealerToken) throw new Error("Dealer access token was not issued");
  const dealerHeaders = { ...headers, Authorization: "Bearer " + dealerToken };
  const me = await request("/api/dealer/me", { headers: dealerHeaders }, 200);
  if (me.business?.id !== businessId) throw new Error("Dealer token resolved to the wrong business");

  const booking = await request("/api/bookings", post({
    business_id: businessId,
    customer_name: "Nanded.Help QA Customer",
    customer_phone: "9999999997",
    service_requested: "Automated QA booking " + marker,
    details: "Temporary test record; no contact or message is sent.",
    service_address: "Automated QA only",
    privacy_consent: true
  }), 201);
  bookingId = booking.id;
  if (!bookingId) throw new Error("Booking response did not include an id");

  const dealerBookings = await request("/api/dealer/bookings", { headers: dealerHeaders }, 200);
  if (!(dealerBookings.bookings || []).some(x => x.id === bookingId)) throw new Error("Dealer dashboard did not show its business booking");
  await request("/api/dealer/bookings/" + encodeURIComponent(bookingId), { method: "PATCH", headers: dealerHeaders, body: JSON.stringify({ status: "contacted" }) }, 200);
  await request("/api/dealer/bookings/" + encodeURIComponent(bookingId), { method: "PATCH", headers: dealerHeaders, body: JSON.stringify({ status: "accepted" }) }, 200);
  await request("/api/dealer/bookings/" + encodeURIComponent(bookingId), { method: "PATCH", headers: dealerHeaders, body: JSON.stringify({ status: "completed" }) }, 200);
  await request("/api/dealer/bookings/" + encodeURIComponent(bookingId), { method: "PATCH", headers: dealerHeaders, body: JSON.stringify({ status: "contacted" }) }, 409);
  const updatedBookings = await request("/api/dealer/bookings", { headers: dealerHeaders }, 200);
  if (!(updatedBookings.bookings || []).some(x => x.id === bookingId && x.status === "completed")) throw new Error("Dealer booking status transition guard did not persist");
  checks.push({ step: "dealer login, booking isolation and status transition guard passed", bookingId });

  await request("/api/admin/dealers/" + encodeURIComponent(businessId) + "/access", { method: "DELETE", headers: adminHeaders }, 200);
  await request("/api/dealer/me", { headers: dealerHeaders }, 401);
  checks.push({ step: "dealer key revocation passed" });

  const rejectedRegistration = await request("/api/business-registrations", post({
    business_name: "Nanded Help QA REJECT " + marker,
    category_id: "home-repair",
    business_type: "service",
    phone: "9999999995",
    address: "Temporary rejected QA registration",
    taluka_id: "nanded",
    privacy_consent: true
  }), 201);
  await request("/api/admin/registrations/" + encodeURIComponent(rejectedRegistration.id), patch({ status: "rejected" }), 200);
  checks.push({ step: "registration rejection passed" });

  const csvName = "Nanded Help QA CSV " + marker;
  const csvPhone = "9" + marker.replace(/\D/g, "").slice(-9);
  const csvRow = { name: csvName, category_id: "home-repair", subcategory: "QA import", business_type: "service", description: "Temporary CSV QA record", phone: csvPhone, address: "Temporary CSV QA address", locality: "Nanded", taluka_id: "nanded", source_name: "Automated QA" };
  const csvResult = await request("/api/admin/business-import", post({ rows: [csvRow, csvRow, { name: "Invalid QA row" }] }, true), 200);
  if (csvResult.imported !== 1 || csvResult.duplicates !== 1 || csvResult.invalid !== 1) throw new Error("CSV import duplicate/invalid counts incorrect: " + JSON.stringify(csvResult));
  checks.push({ step: "CSV import, duplicate detection and invalid-row handling passed", csvResult });

  console.log(JSON.stringify({ ok: true, marker, checks }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, marker, businessId, registrationId, claimId, bookingId, checks }, null, 2));
  throw error;
}
