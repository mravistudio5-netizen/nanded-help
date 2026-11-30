import { chromium } from "playwright";

const base = process.env.BASE_URL || "https://nanded-help.mravistudio5.workers.dev";
const browser = await chromium.launch({ headless: true });
const failures = [];
const results = [];
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.on("pageerror", error => failures.push("Browser JS error at " + page.url() + ": " + error.stack));

async function visit(path, titlePart, requiredSelector) {
  const response = await page.goto(base + path, { waitUntil: "domcontentloaded" });
  if (!response || response.status() !== 200) throw new Error(path + " did not return HTTP 200");
  if (!((await page.title()).includes(titlePart))) throw new Error(path + " title mismatch: " + await page.title());
  if (requiredSelector && !(await page.locator(requiredSelector).count())) throw new Error(path + " missing " + requiredSelector);
  await page.waitForTimeout(700);
  const dimensions = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const content = document.documentElement.scrollWidth;
    const offenders = [...document.querySelectorAll("body *")].map(el => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return { tag: el.tagName, id: el.id, className: typeof el.className === "string" ? el.className : "", text: (el.innerText || "").slice(0,70), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), position: cs.position, minWidth: cs.minWidth, whiteSpace: cs.whiteSpace };
    }).filter(x => x.right > viewport + 2 || x.left < -2).sort((a,b) => b.right-a.right).slice(0,12);
    return { viewport, content, offenders };
  });
  if (dimensions.content > dimensions.viewport + 2) failures.push(path + " horizontal overflow at 390px: " + JSON.stringify(dimensions));
  results.push({ path, status: response.status(), title: await page.title(), dimensions });
}

try {
  await visit("/", "Nanded.Help", "#q");
  const simpleNavCount = await page.locator(".header .nav a").count();
  if (simpleNavCount > 3) throw new Error("Homepage navigation is not simplified: " + simpleNavCount + " links");
  if (!(await page.locator("#toggleCategories").count())) throw new Error("Homepage category expand control missing");
  if (await page.locator("#toggleCategories").isVisible()) await page.locator("#toggleCategories").click();
  const homepagePagination = await page.evaluate(async () => {
    const first = await (await fetch("/api/businesses?limit=1&offset=0")).json();
    return { total: first.total, categoryCount: first.categories?.length, renderedCategoryCount: document.querySelectorAll("#filterCat option").length, categoryCards: document.querySelectorAll("#cats [data-cat]").length, loadMoreExists: !!document.querySelector("#loadMore") };
  });
  if (typeof homepagePagination.total !== "number" || !homepagePagination.loadMoreExists) throw new Error("Homepage pagination controls or total count missing: " + JSON.stringify(homepagePagination));
  if (typeof homepagePagination.categoryCount !== "number" || homepagePagination.renderedCategoryCount < homepagePagination.categoryCount + 1 || homepagePagination.categoryCards < homepagePagination.categoryCount + 1) throw new Error("Homepage category filters do not match live business categories: " + JSON.stringify(homepagePagination));
  const homepageCards = await page.locator("#cards .business").count();
  if (homepagePagination.total > 0 && homepageCards < 1) throw new Error("Homepage did not render first page of business listings");
  if (homepagePagination.total > 50 && !(await page.locator("#loadMore").isVisible())) throw new Error("Homepage Load More is not visible when more than 50 listings exist");
  results.push({ step: "homepage listing pagination", ...homepagePagination, renderedFirstPage: homepageCards });
  await visit("/directory.html", "Nanded Business Directory", "#grid");
  const cards = await page.locator("#grid .card").count();
  if (cards < 1) throw new Error("Directory UI did not render any business cards");
  const directoryApi = await page.evaluate(async () => {
    const first = await (await fetch("/api/businesses?limit=1&offset=0")).json();
    const second = first.total > 1 ? await (await fetch("/api/businesses?limit=1&offset=1")).json() : { businesses: [] };
    return { total: first.total, firstCount: first.businesses?.length || 0, secondCount: second.businesses?.length || 0, distinctPages: first.total <= 1 || first.businesses?.[0]?.id !== second.businesses?.[0]?.id, hasMore: first.has_more };
  });
  if (typeof directoryApi.total !== "number" || directoryApi.firstCount !== 1 || !directoryApi.distinctPages) throw new Error("Directory API pagination failed: " + JSON.stringify(directoryApi));
  results.push({ step: "directory API pagination and total count", ...directoryApi });
  results.push({ step: "directory cards rendered", count: cards });

  await visit("/book.html", "Book a Service", "#form");
  await page.waitForFunction(() => { const count = document.querySelector("#providerCount"); return !!count && count.textContent.includes("service providers"); }, null, { timeout: 15000 }).catch(async error => { const state = await page.evaluate(() => ({ title: document.title, countText: document.querySelector("#providerCount")?.textContent, loadMoreText: document.querySelector("#loadMoreProviders")?.textContent, listText: document.querySelector("#list")?.innerText?.slice(0,300), categoryOptions: document.querySelector("#categorySelect")?.options?.length })); throw new Error("Booking provider list did not finish loading: " + JSON.stringify(state) + "; " + error.message); });
  const bookingPagination = await page.evaluate(async () => {
    const data = await (await fetch("/api/businesses?type=service&limit=1&offset=0")).json();
    return { total: data.total, serviceCategoryCount: data.service_categories?.length, renderedCategoryCount: document.querySelectorAll("#categorySelect option").length, loadMoreExists: !!document.querySelector("#loadMoreProviders") };
  });
  if (typeof bookingPagination.total !== "number" || !bookingPagination.loadMoreExists) throw new Error("Booking provider pagination controls or total count missing: " + JSON.stringify(bookingPagination));
  if (typeof bookingPagination.serviceCategoryCount !== "number" || bookingPagination.renderedCategoryCount < bookingPagination.serviceCategoryCount + 1) throw new Error("Booking category selector does not show the complete service category list: " + JSON.stringify(bookingPagination));
  if (bookingPagination.total > 50 && !(await page.locator("#loadMoreProviders").isVisible())) throw new Error("Booking Load More is not visible when more than 50 service providers exist");
  results.push({ step: "booking provider pagination", ...bookingPagination });
  const bookingValid = await page.locator("#form").evaluate(form => form.checkValidity());
  if (bookingValid) throw new Error("Empty booking form unexpectedly passes native required-field validation");
  const providerCards = await page.locator("#list .card").count();
  const categoryOptions = await page.locator("#categorySelect option").count();
  if (categoryOptions < 1) throw new Error("Service category selector did not render");
  if (providerCards > 0) {
    const firstCard = page.locator("#list .card").first();
    const contactButton = firstCard.locator("[data-contact]");
    await contactButton.click();
    if (!(await firstCard.locator(".contact-panel").isVisible())) throw new Error("Book Service did not reveal provider contact panel");
    const providerId = await firstCard.getAttribute("data-provider-card");
    const providerLink = await page.locator("#list .card").first().locator(".contact-panel a[href^='tel:']").count();
    const whatsappLinks = await firstCard.locator(".contact-panel a[href*='wa.me/']").count();
    results.push({ step: "provider contact panel", providerId, callLinks: providerLink, whatsappLinks });
    await page.goto(base + "/book.html?provider=" + encodeURIComponent(providerId), { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    if (!(await page.locator("#list .card").first().locator(".contact-panel").isVisible())) throw new Error("Homepage Book Service deep link did not auto-open provider contact");
  }
  results.push({ step: "booking form required fields and categories", validWhenEmpty: bookingValid, providers: providerCards, categoryOptions });

  await visit("/admin.html", "Admin Dashboard", "#loadMoreAdminBusinesses");
  if (!(await page.locator("#search").count()) || !(await page.locator("#businessPageInfo").count()) || !(await page.locator("#loadMoreQueue").count()) || !(await page.locator("#queuePageInfo").count())) throw new Error("Admin business or review-queue pagination controls missing");
  results.push({ step: "admin business pagination controls present" });

  await visit("/register.html", "Business Register", "#form");
  const registrationValid = await page.locator("#form").evaluate(form => form.checkValidity());
  if (registrationValid) throw new Error("Empty registration form unexpectedly passes native required-field validation");
  const websiteInput = page.locator('#form input[name="website"]');
  if (await websiteInput.getAttribute("type") !== "text") throw new Error("Website field should accept a plain domain, not require URL scheme");
  await websiteInput.fill("www.example.com");
  if (await websiteInput.inputValue() !== "www.example.com") throw new Error("Website field altered a plain domain");
  results.push({ step: "website accepts plain domain without https", value: await websiteInput.inputValue() });
  await websiteInput.fill("");
  const consentRequired = await page.locator('#form input[name="privacy_consent"]').evaluate(el => el.required);
  if (!consentRequired) throw new Error("Registration privacy consent is not required");
  results.push({ step: "registration required fields and consent", validWhenEmpty: registrationValid, consentRequired });

  await visit("/claim.html", "Claim Your Business", "#form");
  await page.waitForFunction(() => document.querySelectorAll('select[name="business_id"] option').length > 1, { timeout: 10000 });
  const claimValid = await page.locator("#form").evaluate(form => form.checkValidity());
  if (claimValid) throw new Error("Empty owner claim form unexpectedly passes native required-field validation");
  results.push({ step: "owner claim business options and required fields", validWhenEmpty: claimValid });

  await visit("/admin", "Admin Dashboard", "#login");
  await visit("/dealer", "Dealer Dashboard", "#login");

  await page.setViewportSize({ width: 320, height: 740 });
  for (const path of ["/", "/directory.html", "/book.html", "/register.html", "/claim.html"]) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(400);
    const dimensions = await page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      const content = document.documentElement.scrollWidth;
      const offenders = [...document.querySelectorAll("body *")].map(el => {
        const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
        return { tag: el.tagName, id: el.id, className: typeof el.className === "string" ? el.className : "", text: (el.innerText || "").slice(0,70), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), position: cs.position, minWidth: cs.minWidth, whiteSpace: cs.whiteSpace };
      }).filter(x => x.right > viewport + 2 || x.left < -2).sort((a,b) => b.right-a.right).slice(0,12);
      return { viewport, content, offenders };
    });
    if (dimensions.content > dimensions.viewport + 2) failures.push(path + " horizontal overflow at 320px: " + JSON.stringify(dimensions));
    results.push({ path, mobile320: dimensions });
  }

  // Admin and Dealer login screens must also fit narrow phones (without credentials).
  for (const path of ["/admin", "/dealer"]) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(350);
    const layout = await page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      const content = document.documentElement.scrollWidth;
      const login = document.querySelector("#login");
      const input = document.querySelector("#token");
      const lr = login?.getBoundingClientRect();
      const ir = input?.getBoundingClientRect();
      return {
        viewport, content,
        loginWithinViewport: !!lr && lr.left >= -1 && lr.right <= viewport + 1,
        tokenWithinViewport: !!ir && ir.left >= -1 && ir.right <= viewport + 1,
        loginWidth: lr ? Math.round(lr.width) : 0,
        tokenWidth: ir ? Math.round(ir.width) : 0
      };
    });
    if (layout.content > layout.viewport + 2 || !layout.loginWithinViewport || !layout.tokenWithinViewport) {
      failures.push(path + " login layout does not fit 320px viewport: " + JSON.stringify(layout));
    }
    results.push({ path, mobile320Login: layout });
  }

  if (failures.length) throw new Error(failures.join("\n"));
  console.log(JSON.stringify({ ok: true, results, pageErrors: failures }, null, 2));
} finally {
  await browser.close();
}
