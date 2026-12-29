const DB_NAME = "wildlife-field-system";
const DB_VERSION = 1;
let db;
let pickMap, pickMarker, archiveMap;

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("records")) {
        const store = database.createObjectStore("records", {keyPath:"id"});
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function storeRecord(record) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("records","readwrite");
    tx.objectStore("records").put(record);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
function getRecords() {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("records","readonly");
    const req = tx.objectStore("records").getAll();
    req.onsuccess = () => resolve(req.result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
    req.onerror = () => reject(req.error);
  });
}
function deleteAll() {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("records","readwrite");
    tx.objectStore("records").clear();
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
function makeId() {
  return "REC-" + new Date().toISOString().replace(/[-:.TZ]/g,"").slice(0,14) + "-" + crypto.randomUUID().slice(0,6).toUpperCase();
}
function fileToDataURL(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
function showView(view) {
  ["new","records","map","system"].forEach(name => {
    document.getElementById("view-"+name).classList.toggle("hidden", name!==view);
  });
  document.querySelectorAll(".tab").forEach(btn => btn.setAttribute("aria-selected", String(btn.dataset.view===view)));
  if (view==="records") renderRecords();
  if (view==="system") updateStatus();
  if (view==="map") renderArchiveMap();
  if (view==="new") setTimeout(initPickMap, 100);
}
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click",()=>showView(btn.dataset.view)));

document.getElementById("recordForm").addEventListener("submit", async event => {
  event.preventDefault();
  const status = document.getElementById("saveStatus");
  const files = [...document.getElementById("photos").files];
  if (files.length>5) { status.textContent="LIMIT: choose no more than five photographs."; return; }
  if (files.some(file=>!file.type.startsWith("image/"))) { status.textContent="ERROR: image files only."; return; }
  status.textContent="SAVING RECORD TO THIS DEVICE…";
  try {
    const photos = await Promise.all(files.map(async file => ({name:file.name,type:file.type,data:await fileToDataURL(file)})));
    const record = {
      id:makeId(), createdAt:new Date().toISOString(),
      observationDate:document.getElementById("date").value,
      observationTime:document.getElementById("time").value,
      species:document.getElementById("species").value.trim() || "Unidentified",
      group:document.getElementById("group").value,
      habitat:document.getElementById("habitat").value,
      location:document.getElementById("location").value.trim(),
      latitude:document.getElementById("latitude").value.trim() ? Number(document.getElementById("latitude").value) : null,
      longitude:document.getElementById("longitude").value.trim() ? Number(document.getElementById("longitude").value) : null,
      notes:document.getElementById("notes").value.trim(),
      photos, syncStatus:"LOCAL — NOT YET SYNCED"
    };
    if ((record.latitude===null)!==(record.longitude===null)) throw new Error("Enter both latitude and longitude, or leave both blank.");
    if (record.latitude!==null && (!Number.isFinite(record.latitude)||!Number.isFinite(record.longitude)||Math.abs(record.latitude)>90||Math.abs(record.longitude)>180)) throw new Error("Coordinates are not valid.");
    await storeRecord(record);
    document.getElementById("recordForm").reset();
    document.getElementById("date").value=new Date().toISOString().slice(0,10);
    status.textContent="SAVED: "+record.id+" — stored on this device.";
  } catch(error) {
    status.textContent="SAVE FAILED: "+error.message;
  }
});
async function renderRecords() {
  const list=document.getElementById("recordList"), empty=document.getElementById("empty");
  const query=document.getElementById("search").value.toLowerCase();
  const records=await getRecords();
  const filtered=records.filter(r=>[r.id,r.species,r.group,r.habitat,r.location,r.notes].join(" ").toLowerCase().includes(query));
  list.replaceChildren();
  empty.classList.toggle("hidden",filtered.length!==0);
  filtered.forEach(record=>{
    const card=document.createElement("article"); card.className="record";
    const title=document.createElement("strong"); title.textContent=record.species+" · "+record.group;
    const meta=document.createElement("small"); meta.textContent=record.id+" | "+record.observationDate+" "+(record.observationTime||"")+" | "+record.habitat+" | "+record.syncStatus;
    const notes=document.createElement("p"); notes.textContent=record.notes||"No notes entered."; notes.className="muted";
    card.append(title,meta,notes);
    if(record.location){const loc=document.createElement("small");loc.textContent="Location: "+record.location;card.append(loc);}
    if(record.latitude!==null && record.longitude!==null){const coords=document.createElement("small");coords.textContent="Map pin: "+record.latitude+", "+record.longitude+" ";const link=document.createElement("a");link.className="maplink";link.href="https://www.openstreetmap.org/?mlat="+encodeURIComponent(record.latitude)+"&mlon="+encodeURIComponent(record.longitude)+"#map=16/"+encodeURIComponent(record.latitude)+"/"+encodeURIComponent(record.longitude);link.target="_blank";link.rel="noopener";link.textContent="Open map";coords.append(link);card.append(coords);}
    if(record.photos.length){const strip=document.createElement("div");strip.className="photos";record.photos.forEach(photo=>{const img=document.createElement("img");img.src=photo.data;img.alt="Observation photograph";strip.append(img);});card.append(strip);}
    list.append(card);
  });
}
document.getElementById("search").addEventListener("input",renderRecords);

function initPickMap() {
  if (!window.L) {
    document.getElementById("mapStatus").textContent = "Interactive map unavailable. You can still enter coordinates manually.";
    return;
  }
  if (!pickMap) {
    pickMap = L.map("pickMap").setView([50.9,-1.4], 8);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
    }).addTo(pickMap);
    pickMap.on("click", event => setPin(event.latlng.lat,event.latlng.lng));
  }
  setTimeout(()=>pickMap.invalidateSize(),100);
}
function setPin(lat,lng) {
  document.getElementById("latitude").value=lat.toFixed(6);
  document.getElementById("longitude").value=lng.toFixed(6);
  document.getElementById("mapStatus").textContent="PIN SET: "+lat.toFixed(6)+", "+lng.toFixed(6);
  if (window.L && pickMap) {
    if(pickMarker) pickMarker.remove();
    pickMarker=L.marker([lat,lng]).addTo(pickMap);
  }
}
async function renderArchiveMap() {
  const records=await getRecords();
  const located=records.filter(r=>Number.isFinite(r.latitude)&&Number.isFinite(r.longitude));
  const label=document.getElementById("mapRecords");
  label.textContent=located.length+" mapped observation(s) out of "+records.length+" record(s).";
  if(!window.L){label.textContent+=" Interactive map needs an internet connection; coordinates remain saved.";return;}
  if(!archiveMap){
    archiveMap=L.map("archiveMap").setView([54.5,-3.0],6);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(archiveMap);
  }
  setTimeout(()=>archiveMap.invalidateSize(),100);
  if(archiveMap._recordMarkers){archiveMap._recordMarkers.forEach(m=>m.remove());}
  archiveMap._recordMarkers=located.map(r=>L.marker([r.latitude,r.longitude]).addTo(archiveMap).bindPopup("<b>"+escapeHTML(r.species)+"</b><br>"+escapeHTML(r.observationDate)+"<br>"+escapeHTML(r.id)));
  if(located.length){const group=L.featureGroup(archiveMap._recordMarkers);archiveMap.fitBounds(group.getBounds().pad(0.2));}
}
function escapeHTML(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
document.getElementById("latitude").addEventListener("change",()=>{const lat=Number(document.getElementById("latitude").value),lng=Number(document.getElementById("longitude").value);if(Number.isFinite(lat)&&Number.isFinite(lng))setPin(lat,lng);});
document.getElementById("longitude").addEventListener("change",()=>{const lat=Number(document.getElementById("latitude").value),lng=Number(document.getElementById("longitude").value);if(Number.isFinite(lat)&&Number.isFinite(lng))setPin(lat,lng);});
async function updateStatus() {
  const records=await getRecords();
  document.getElementById("deviceStatus").textContent =
    (navigator.onLine?"NETWORK: ONLINE":"NETWORK: OFFLINE")+" | LOCAL RECORDS: "+records.length+" | STORAGE: INDEXEDDB";
}
document.getElementById("export").addEventListener("click",async()=>{
  const records=await getRecords();
  const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),records},null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="wildlife-field-backup-"+new Date().toISOString().slice(0,10)+".json";a.click();URL.revokeObjectURL(url);
});
document.getElementById("clear").addEventListener("click",async()=>{
  if(confirm("Permanently delete all records stored on this device? Export a backup first.")){
    await deleteAll();renderRecords();updateStatus();alert("Local records deleted.");
  }
});
window.addEventListener("online",updateStatus);
window.addEventListener("offline",updateStatus);
(async()=>{
  document.getElementById("date").value=new Date().toISOString().slice(0,10);
  try {
    db=await openDB();
    document.getElementById("connection").textContent=navigator.onLine?"SYSTEM READY · NETWORK AVAILABLE":"SYSTEM READY · OFFLINE MODE";
    if("serviceWorker" in navigator) {
      try { await navigator.serviceWorker.register("./sw.js"); } catch(e) { console.warn("Service worker registration failed",e); }
    }
    updateStatus();
    initPickMap();
  } catch(error) {
    document.getElementById("connection").textContent="STORAGE ERROR — "+error.message;
  }
})();