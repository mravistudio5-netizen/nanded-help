const sampleProviders = [
 {id:"sample-1",name:"Home Repair Services",service:"Electrician · Plumber · Carpenter",category:"Home Repair",location:"Nanded",icon:"⌂",price:"विनंतीनुसार दर",description:"घरातील दुरुस्ती आणि maintenance"},
 {id:"sample-2",name:"Vehicle Care",service:"Bike · Car mechanic",category:"Vehicle",location:"Nanded",icon:"↗",price:"विनंतीनुसार दर",description:"वाहन दुरुस्ती आणि देखभाल"},
 {id:"sample-3",name:"Appliance Service",service:"AC · Fridge · RO",category:"Electronics",location:"Degloor",icon:"⌁",price:"विनंतीनुसार दर",description:"घरगुती उपकरणांची service"},
 {id:"sample-4",name:"Cleaning Support",service:"Home · Office cleaning",category:"Cleaning",location:"Nanded",icon:"✧",price:"विनंतीनुसार दर",description:"घर आणि कार्यालय स्वच्छता"},
 {id:"sample-5",name:"Beauty & Care",service:"Salon · Grooming",category:"Beauty",location:"Mukhed",icon:"✳",price:"विनंतीनुसार दर",description:"वैयक्तिक grooming आणि care"},
 {id:"sample-6",name:"Event Services",service:"Decoration · Photography",category:"Events",location:"Kinwat",icon:"◇",price:"विनंतीनुसार दर",description:"कार्यक्रम आणि समारंभ सेवा"},
 {id:"sample-7",name:"Business Support",service:"Design · Accounting · IT",category:"Professional",location:"Nanded",icon:"▤",price:"विनंतीनुसार दर",description:"व्यवसायासाठी professional support"},
 {id:"sample-8",name:"Daily Needs",service:"Delivery · Errands",category:"Daily Needs",location:"Loha",icon:"＋",price:"विनंतीनुसार दर",description:"दैनंदिन गरजांसाठी मदत"}
];
const $ = (s) => document.querySelector(s);
const providerGrid=$("#providerGrid"), searchInput=$("#searchInput"), locationFilter=$("#locationFilter");
let activeCategory="";
function renderProviders(){
 const term=searchInput.value.trim().toLowerCase(), location=locationFilter.value;
 const list=sampleProviders.filter(p=>(!activeCategory||p.category===activeCategory)&&(!location||p.location===location)&&(!term||[p.name,p.service,p.category,p.location,p.description].join(" ").toLowerCase().includes(term)));
 providerGrid.innerHTML=list.map(p=>`<article class="provider-card"><div class="provider-top"><div class="provider-icon">${p.icon}</div><span class="sample-tag">SAMPLE PREVIEW</span></div><h3>${p.name}</h3><p>${p.description}</p><div class="provider-meta"><span>⌖ ${p.location}</span><span>◷ ${p.price}</span></div><button class="btn btn-accent book-btn" data-id="${p.id}">Booking request <span>→</span></button></article>`).join("");
 $("#resultCount").textContent=list.length+" sample service categories / cards";
 $("#emptyState").classList.toggle("hidden",list.length>0);
}
function notify(message){const t=$("#toast");t.textContent=message;t.classList.add("show");clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.classList.remove("show"),3000)}
function openDialog(d){if(typeof d.showModal==="function")d.showModal();else notify("तुमचा browser dialog support करत नाही.");}
function closeDialogs(){document.querySelectorAll("dialog[open]").forEach(d=>d.close())}
document.addEventListener("click",e=>{
 const cat=e.target.closest(".category");
 if(cat){document.querySelectorAll(".category").forEach(x=>x.classList.remove("active"));cat.classList.add("active");activeCategory=cat.dataset.category;renderProviders();}
 const book=e.target.closest(".book-btn");
 if(book){const p=sampleProviders.find(x=>x.id===book.dataset.id);$("#bookingProviderId").value=p.id;$("#bookingServiceName").textContent=p.name+" · "+p.service;openDialog($("#bookingDialog"));}
 if(e.target.matches("[data-close]"))closeDialogs();
});
searchInput.addEventListener("input",renderProviders);locationFilter.addEventListener("change",renderProviders);
$("#searchBtn").addEventListener("click",()=>{$("#services").scrollIntoView({behavior:"smooth"});renderProviders()});
$("#clearFilters").addEventListener("click",()=>{searchInput.value="";locationFilter.value="";activeCategory="";document.querySelectorAll(".category").forEach(x=>x.classList.toggle("active",!x.dataset.category));renderProviders()});
["#joinTop","#joinCta"].forEach(s=>$(s).addEventListener("click",()=>openDialog($("#providerDialog"))));
$("#bookingDate").min=new Date().toISOString().slice(0,10);
$("#bookingForm").addEventListener("submit",e=>{
 e.preventDefault();const fd=new FormData(e.currentTarget);const booking={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),providerId:$("#bookingProviderId").value,name:fd.get("name"),phone:fd.get("phone"),location:fd.get("location"),details:fd.get("details"),date:fd.get("date"),status:"Demo request — not sent",createdAt:new Date().toISOString()};
 const saved=JSON.parse(localStorage.getItem("nh_demo_bookings")||"[]");saved.push(booking);localStorage.setItem("nh_demo_bookings",JSON.stringify(saved));e.currentTarget.reset();closeDialogs();notify("Demo booking या browser मध्ये save झाली. Provider ला पाठवलेली नाही.");
});
$("#providerForm").addEventListener("submit",e=>{
 e.preventDefault();const fd=new FormData(e.currentTarget);const provider={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),business:fd.get("business"),phone:fd.get("phone"),category:fd.get("category"),location:fd.get("location"),service:fd.get("service"),status:"Pending demo approval",createdAt:new Date().toISOString()};
 const saved=JSON.parse(localStorage.getItem("nh_demo_providers")||"[]");saved.push(provider);localStorage.setItem("nh_demo_providers",JSON.stringify(saved));e.currentTarget.reset();closeDialogs();notify("Registration demo स्वरूपात save झाली. Live approval workflow अजून जोडलेला नाही.");
});
renderProviders();
if("serviceWorker" in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));