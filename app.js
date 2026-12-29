
const DB_NAME = "wildlife-field-system";
const DB_VERSION = 1;

let db;
let map;
let markers = [];

const $ = id => document.getElementById(id);

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains("records")) {
        const store = database.createObjectStore("records", { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getRecords() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readonly");
    const request = tx.objectStore("records").getAll();

    request.onsuccess = () => {
      resolve(request.result.sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt))
      ));
    };

    request.onerror = () => reject(request.error);
  });
}

function saveRecord(record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    tx.objectStore("records").put(record);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function makeId() {
  return "REC-" + Date.now() + "-" +
    crypto.randomUUID().slice(0, 6).toUpperCase();
}

function showIdentification(name, probability) {
  const percentage = Math.round(probability * 100);
  $("identification").textContent =
    name + " — " + percentage + "%";
}

$("photo").addEventListener("change", async () => {
  const file = $("photo").files[0];

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    alert("Please select an image.");
    $("photo").value = "";
    return;
  }

  $("preview").src = await fileToDataURL(file);
  $("preview").hidden = false;
  $("identification").textContent = "";
});

// Photo-only identification. Runs only when the report is submitted.
async function identifyPhoto(file) {
  const form = new FormData();
  form.append("image", file);

  const response = await fetch(
    "https://multi-source.identify.biodiversityanalysis.eu/v2/observation/identify",
    {
      method: "POST",
      body: form
    }
  );

  if (!response.ok) {
    throw new Error("Identification service unavailable");
  }

  const result = await response.json();
  const prediction = result.predictions?.[0]?.taxa?.items?.[0];

  if (!prediction || typeof prediction.probability !== "number") {
    throw new Error("No identification returned");
  }

  return {
    name: prediction.scientific_name,
    probability: prediction.probability
  };
}

$("locationButton").addEventListener("click", () => {
  $("locationStatus").textContent = "Finding location...";

  if (!navigator.geolocation) {
    $("locationStatus").textContent = "GPS unavailable";
    return;
  }

  navigator.geolocation.getCurrentPosition(
    position => {
      $("locationStatus").dataset.latitude =
        position.coords.latitude;
      $("locationStatus").dataset.longitude =
        position.coords.longitude;

      $("locationStatus").textContent =
        "Location recorded: " +
        position.coords.latitude.toFixed(5) + ", " +
        position.coords.longitude.toFixed(5);
    },
    () => {
      $("locationStatus").textContent =
        "Location unavailable. Report can still be saved.";
    },
    { enableHighAccuracy: true, timeout: 15000 }
  );
});

$("reportForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("reportForm").querySelector(
    'button[type="submit"]'
  );

  const file = $("photo").files[0];

  if (!file) {
    alert("Please add a photograph.");
    return;
  }

  button.disabled = true;
  button.textContent = "PROCESSING REPORT...";

  let identification = null;

  try {
    if (navigator.onLine) {
      try {
        identification = await identifyPhoto(file);
        showIdentification(
          identification.name,
          identification.probability
        );
      } catch (error) {
        $("identification").textContent = "Unidentified";
      }
    } else {
      $("identification").textContent = "Unidentified";
    }

    const photoData = await fileToDataURL(file);

    const latitude = $("locationStatus").dataset.latitude;
    const longitude = $("locationStatus").dataset.longitude;

    const record = {
      id: makeId(),
      createdAt: new Date().toISOString(),
      observationDate: $("date").value,
      observationTime: "",
      species: identification?.name || "Unidentified",
      identification: identification ? {
        name: identification.name,
        probability: identification.probability
      } : null,
      group: "",
      habitat: $("habitat").value,
      location: "",
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      notes: $("notes").value.trim(),
      photos: [{
        name: file.name,
        type: file.type,
        data: photoData
      }],
      syncStatus: "LOCAL — NOT YET SYNCED"
    };

    await saveRecord(record);

    $("reportForm").reset();
    $("preview").hidden = true;
    $("preview").removeAttribute("src");
    $("identification").textContent = "";
    $("locationStatus").textContent = "Location not recorded";
    delete $("locationStatus").dataset.latitude;
    delete $("locationStatus").dataset.longitude;

    alert("Report saved: " + record.id);
    renderRecords();
    renderMap();

  } catch (error) {
    alert("Could not save report: " + error.message);
  } finally {
    button.disabled = false;
    button.textContent = "SUBMIT REPORT";
  }
});

async function renderRecords() {
  const records = await getRecords();
  const container = $("records");

  container.replaceChildren();

  records.forEach(record => {
    const card = document.createElement("article");
    card.style.cssText =
      "padding:15px;margin:12px 0;background:#202c25;border-radius:8px";

    const title = document.createElement("h3");
    title.textContent = record.species || "Unidentified";
    card.append(title);

    const details = document.createElement("p");
    details.textContent =
      (record.observationDate || "") + " · " +
      (record.habitat || "");
    card.append(details);

    if (record.photos?.[0]?.data) {
      const image = document.createElement("img");
      image.src = record.photos[0].data;
      image.alt = "Wildlife observation";
      image.style.cssText =
        "max-width:100%;max-height:240px;object-fit:contain";
      card.append(image);
    }

    if (record.identification) {
      const result = document.createElement("p");
      result.textContent =
        record.identification.name + " — " +
        Math.round(record.identification.probability * 100) + "%";
      card.append(result);
    }

    if (record.notes) {
      const notes = document.createElement("p");
      notes.textContent = record.notes;
      card.append(notes);
    }

    container.append(card);
  });
}

function initMap() {
  if (!window.L || map) return;

  map = L.map("map").setView([50.9, -1.4], 7);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap contributors"
  }).addTo(map);
}

async function renderMap() {
  initMap();

  if (!map) return;

  const records = await getRecords();

  markers.forEach(marker => marker.remove());
  markers = [];

  records.forEach(record => {
    if (
      Number.isFinite(record.latitude) &&
      Number.isFinite(record.longitude)
    ) {
      const marker = L.marker([
        record.latitude,
        record.longitude
      ]).addTo(map);

      marker.bindPopup(
        String(record.species || "Unidentified") +
        " · " + String(record.observationDate || "")
      );

      markers.push(marker);
    }
  });
}

$("exportButton").addEventListener("click", async () => {
  const records = await getRecords();

  const blob = new Blob(
    [JSON.stringify({
      exportedAt: new Date().toISOString(),
      records
    }, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "wildlife-records-backup.json";
  link.click();

  URL.revokeObjectURL(url);
});

const style = document.createElement("style");
style.textContent = `
body {background:#18251e;color:#edf2ed;font-family:Arial,sans-serif;margin:0}
header,main {padding:20px;max-width:1000px;margin:auto}
section {background:#26352c;padding:20px;margin:20px 0;border-radius:10px}
input,select,textarea,button {box-sizing:border-box;width:100%;padding:12px;margin:8px 0;border-radius:5px}
button {background:#52765a;color:white;border:0;font-weight:bold;cursor:pointer}
button:disabled {opacity:.5}
label {display:block;margin-top:12px}
#preview {max-width:100%;max-height:300px;display:block;margin:12px 0}
#map {height:400px;width:100%}
`;
document.head.append(style);

(async () => {
  try {
    db = await openDB();
    $("date").value = new Date().toISOString().slice(0, 10);
    await renderRecords();
    await renderMap();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  } catch (error) {
    alert("Database error: " + error.message);
  }
})();
