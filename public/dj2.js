
// public/dj2.js

const cards = document.getElementById("cards");
const lastTables = document.getElementById("lastTables");
const emptyMsg = document.getElementById("emptyMsg");
const countBadge = document.getElementById("countBadge");

const refreshBtn = document.getElementById("refreshBtn");
const clearAllBtn = document.getElementById("clearAllBtn");
const ordersDot = document.getElementById("ordersDot");
const logoutBtn = document.getElementById("logoutBtn");

const socket = io();

let prevIds = new Set();
let hasBootstrapped = false;
let lastNewBadgeId = null;

let pendingConfirmId = null;
let confirmTimeout = null;

refreshBtn?.addEventListener("click", () => location.reload());

clearAllBtn?.addEventListener("click", async () => {
  const ok = confirm("¿Seguro que quieres BORRAR TODAS las solicitudes?");
  if (!ok) return;

  clearAllBtn.disabled = true;
  const oldText = clearAllBtn.textContent;
  clearAllBtn.textContent = "Limpiando...";

  try {
    await fetch("/api/requests2", { method: "DELETE" });
  } catch (e) {
    alert("No se pudo limpiar. Revisa conexión.");
  } finally {
    clearAllBtn.disabled = false;
    clearAllBtn.textContent = oldText;
  }
});

// Cerrar sesión
logoutBtn?.addEventListener("click", async () => {
  const ok = confirm("¿Cerrar sesión del DJ?");
  if (!ok) return;

  try {
    await fetch("/auth/logout", { method: "POST" });
  } catch {}

  location.href = "/login";
});

// Estado de pedidos DJ 2
function applyOrdersStatus(isOpen) {
  if (!ordersDot) return;

  ordersDot.classList.remove("open", "closed");
  ordersDot.classList.add(isOpen ? "open" : "closed");

  ordersDot.title = isOpen
    ? "Pedidos abiertos"
    : "Pedidos cerrados";

  ordersDot.setAttribute(
    "aria-label",
    isOpen ? "Pedidos abiertos" : "Pedidos cerrados"
  );
}

socket.on("orders:status", (st) => {
  applyOrdersStatus(!!st?.piso2);
});

// Cargar estado de pedidos
async function loadOrdersStatus() {
  try {
    const response = await fetch("/api/orders-status");
    const data = await response.json();

    if (response.ok && data?.ok) {
      applyOrdersStatus(!!data.ordersOpen?.piso2);
    }
  } catch (error) {
    console.error("No se pudo cargar el estado de pedidos:", error);
  }
}

loadOrdersStatus();

function groupByTable(requests) {
  const map = new Map();

  for (const r of requests) {
    if (!map.has(r.table)) map.set(r.table, []);
    map.get(r.table).push(r);
  }

  return map;
}

function uniqueTablesInOrder(requests) {
  const seen = new Set();
  const out = [];

  for (const r of requests) {
    if (!seen.has(r.table)) {
      seen.add(r.table);
      out.push(r.table);
    }
  }

  return out;
}

// Formato de fecha sin segundos
function formatDate(iso) {
  try {
    const d = new Date(iso);

    const day = String(d.getDate()).padStart(2, "0");

    const months = [
      "ENE", "FEB", "MAR", "ABR",
      "MAY", "JUN", "JUL", "AGO",
      "SEP", "OCT", "NOV", "DIC"
    ];

    const mon = months[d.getMonth()] || "";

    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");

    return `${day} ${mon} ${hh}:${mm}`;
  } catch {
    return iso;
  }
}

function render(requests) {
  const currentIds = new Set(requests.map((r) => r.id));
  const newIdSet = new Set();

  if (!hasBootstrapped) {
    prevIds = currentIds;
    hasBootstrapped = true;
  } else {
    for (const id of currentIds) {
      if (!prevIds.has(id)) newIdSet.add(id);
    }

    prevIds = currentIds;
  }

  countBadge.textContent = `${requests.length} pendientes`;
  cards.innerHTML = "";

  if (pendingConfirmId && !currentIds.has(pendingConfirmId)) {
    pendingConfirmId = null;
    clearTimeout(confirmTimeout);
    confirmTimeout = null;
  }

  if (requests.length === 0) {
    emptyMsg.textContent = "No hay solicitudes pendientes.";
    lastTables.innerHTML = `<div>—</div>`;
    return;
  } else {
    emptyMsg.textContent = "";
  }

  const lastReq = requests[requests.length - 1];
  const lastTable = lastReq?.table;
  const lastReqId = lastReq?.id ?? null;

  const tablesOrder = uniqueTablesInOrder(requests);
  const nextUpTable = tablesOrder[0];

  const shouldShowRecien = !!(
    lastReqId && newIdSet.has(lastReqId)
  );

  // Nombre del primer cliente de cada mesa
  const firstNameByTable = new Map();

  for (const r of requests) {
    const key = String(r.table);

    if (!firstNameByTable.has(key)) {
      firstNameByTable.set(key, r.name);
    }
  }

  // Orden de mesas pendientes
  lastTables.innerHTML = tablesOrder
    .map((t, i) => {
      const name = firstNameByTable.get(String(t)) ?? "";

      return `
        <div>
          <span>#${i + 1}</span>
          <span>Mesa ${escapeHtml(t)}</span>
          <span>${escapeHtml(name)}</span>
        </div>
      `;
    })
    .join("");

  const grouped = groupByTable(requests);

  for (const table of tablesOrder) {
    const list = grouped.get(table) || [];

    const hasNewForThisTable = list.some(
      (r) => newIdSet.has(r.id)
    );

    let lastNewId = null;

    for (let i = list.length - 1; i >= 0; i--) {
      if (newIdSet.has(list[i].id)) {
        lastNewId = list[i].id;
        break;
      }
    }

    const isLastTable = String(table) === String(lastTable);
    const isNextUp = String(table) === String(nextUpTable);
    const showRecienBadge = isLastTable && shouldShowRecien;

    const card = document.createElement("div");

    card.className =
      "card table-card" +
      (hasNewForThisTable ? " flash-new" : "") +
      (isNextUp ? " next-up" : "") +
      (showRecienBadge ? " recien-card" : "");

    card.innerHTML = `
      <div class="row">

        <div class="title">
          Mesa ${escapeHtml(table)}

          ${
            isNextUp
              ? `<span class="next-dot" aria-label="Siguiente"></span>`
              : ``
          }
        </div>

        <div style="display:flex; align-items:center; gap:10px;">

          ${
            isLastTable
              ? `
                <span
                  class="status ultima ${
                    showRecienBadge ? "ultima-new" : "ultima-faded"
                  }"
                  data-lastbadge-id="${escapeHtml(lastReqId)}">

                  ${
                    showRecienBadge
                      ? "Recién añadido"
                      : "ÚLTIMA MESA"
                  }

                </span>
              `
              : ``
          }

        </div>
      </div>

      <div class="song-list">

        ${list
          .map((r, idx) => {
            const isLastNew = r.id === lastNewId;

            const confirmClass =
              pendingConfirmId === r.id ? " confirm" : "";

            return `
              <div class="song-item ${isLastNew ? "new-song" : ""}">

                <div class="song-client" style="color:#fff">
                  ${escapeHtml(r.name)}
                </div>

                <div class="song-line">

                  <div class="song-meta">
                    <b>Canción:</b>
                    <span style="color:#fff">
                      ${escapeHtml(r.song)}
                    </span>
                  </div>

                  ${
                    list.length > 1
                      ? `<span class="song-index">#${idx + 1}</span>`
                      : ""
                  }

                </div>

                <div class="song-meta">
                  <b>Artista:</b>
                  <span style="color:#fff">
                    ${escapeHtml(r.artist)}
                  </span>
                </div>

                <div class="song-footer">

                  <div class="song-time">
                    ${escapeHtml(formatDate(r.createdAt))}
                  </div>

                  <button
                    class="icon-btn played-btn${confirmClass}"
                    data-id="${escapeHtml(r.id)}"
                    title="Marcar como reproducida">
                    ✓
                  </button>

                </div>
              </div>
            `;
          })
          .join("")}

      </div>
    `;

    cards.appendChild(card);
  }

  if (
    shouldShowRecien &&
    lastReqId &&
    lastNewBadgeId !== lastReqId
  ) {
    lastNewBadgeId = lastReqId;

    setTimeout(() => {
      const sel = `[data-lastbadge-id="${CSS.escape(
        String(lastReqId)
      )}"]`;

      const el = document.querySelector(sel);

      if (!el) return;

      el.textContent = "ÚLTIMA MESA";
      el.classList.remove("ultima-new");
      el.classList.add("ultima-faded");

      el.closest(".table-card")?.classList.remove("recien-card");

    }, 4000);
  }
}

// Confirmación de canciones
cards.addEventListener("click", async (e) => {
  const btn = e.target.closest(".played-btn");

  if (!btn) return;

  const id = btn.getAttribute("data-id");

  if (!id) return;

  // Segundo clic: confirmar canción
  if (pendingConfirmId === id) {
    clearTimeout(confirmTimeout);

    confirmTimeout = null;
    pendingConfirmId = null;

    btn.disabled = true;
    btn.classList.remove("confirm");

    try {
      const res = await fetch(`/api/requests2/${id}`, {
        method: "DELETE"
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);

        throw new Error(
          data?.error || `Error ${res.status}`
        );
      }

      const listRes = await fetch("/api/requests2");
      const listData = await listRes.json().catch(() => null);

      if (listRes.ok && listData?.ok) {
        render(listData.requests || []);
      }

    } catch (err) {
      btn.disabled = false;
      btn.textContent = "✓";

      alert(
        err?.message ||
        "No se pudo marcar como reproducida. Revisa conexión."
      );
    }

    return;
  }

  // Primer clic: activar confirmación
  pendingConfirmId = id;

  document.querySelectorAll(".played-btn.confirm").forEach((b) => {
    if (b !== btn) b.classList.remove("confirm");
  });

  btn.classList.add("confirm");

  clearTimeout(confirmTimeout);

  confirmTimeout = setTimeout(() => {
    if (pendingConfirmId === id) {
      pendingConfirmId = null;
    }

    btn.classList.remove("confirm");

  }, 2500);
});

// Recibir solicitudes exclusivamente del segundo piso
socket.on("requests2:update", (requests) => {
  render(requests);
});

// Protección de contenido HTML
function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
