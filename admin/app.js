/* Nature Vibe — bookings admin panel.
 *
 * Plain ES2020, no build step: served from /admin by ServeStaticModule.
 * Every data call goes through the existing REST API with a Bearer token;
 * the token is the only thing kept in localStorage.
 */
"use strict";

/* ------------------------------------------------------------- constants */

const STORAGE_KEY = "nature-vibe.admin.session";
const STAFF_ROLES = ["admin", "staff"];
const PAGE_SIZE = 20;
const STATUS_ORDER = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
  "NO_SHOW",
];

/* ---------------------------------------------------------------- state */

const state = {
  session: null, // { accessToken, refreshToken, user }
  status: "", // "" = every status
  page: 1,
  meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 },
  bookings: [],
  detailId: null,
  rejectId: null,
  loading: false,
};

/* ------------------------------------------------------------- helpers */

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

const numberFormat = new Intl.NumberFormat("en-US");
const dayFormat = new Intl.DateTimeFormat(undefined, {
  day: "2-digit",
  month: "short",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const weekdayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
});

function formatPrice(value) {
  return `${numberFormat.format(Number(value) || 0)} Ks`;
}

function formatDuration(minutes) {
  const total = Number(minutes) || 0;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours && mins) return `${hours}h ${mins}m`;
  if (hours) return `${hours}h`;
  return `${mins}m`;
}

function statusLabel(status) {
  if (status === "NO_SHOW") return "No show";
  return status.charAt(0) + status.slice(1).toLowerCase();
}

function parseDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function whenLine(booking) {
  const start = parseDate(booking.startsAt);
  const end = parseDate(booking.endsAt);
  if (!start) return "—";
  const startAt = timeFormat.format(start);
  const endAt = end ? timeFormat.format(end) : "";
  return `${dayFormat.format(start)} · ${startAt}${endAt ? ` – ${endAt}` : ""}`;
}

function whenSubLine(booking) {
  const start = parseDate(booking.startsAt);
  const parts = [formatDuration(booking.totalDuration)];
  if (start) parts.push(weekdayFormat.format(start));
  return parts.join(" · ");
}

/* --------------------------------------------------------- http plumbing */

async function rawRequest(path, { method = "GET", body, token } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach the server. Check your connection.");
  }
  return response;
}

async function readError(response) {
  const payload = await response.json().catch(() => null);
  const message = payload && payload.message;
  const text = Array.isArray(message)
    ? message.join(" ")
    : typeof message === "string" && message
      ? message
      : `Request failed (${response.status})`;
  const error = new Error(text);
  error.status = response.status;
  return error;
}

/** Exchange the stored refresh token for a fresh pair. Never throws. */
async function refreshSession() {
  const refreshToken = state.session && state.session.refreshToken;
  if (!refreshToken) return false;
  try {
    const response = await rawRequest("/auth/refresh", {
      method: "POST",
      body: { refreshToken },
    });
    if (!response.ok) return false;
    const data = await response.json();
    if (!data || !data.accessToken) return false;
    saveSession(data);
    return true;
  } catch {
    return false;
  }
}

/**
 * Authenticated JSON call. On 401 it refreshes once and retries; if the
 * refresh fails the session ends and the sign-in screen appears.
 */
async function api(path, options = {}) {
  let response = await rawRequest(path, {
    ...options,
    token: state.session && state.session.accessToken,
  });

  if (response.status === 401 && state.session) {
    if (await refreshSession()) {
      response = await rawRequest(path, {
        ...options,
        token: state.session.accessToken,
      });
    } else {
      endSession();
      throw new Error("Your session expired. Please sign in again.");
    }
  }

  if (!response.ok) throw await readError(response);
  return response.json();
}

/* -------------------------------------------------------- session store */

function saveSession(session) {
  state.session = session;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* storage unavailable — the session still works for this page load */
  }
}

function clearSession() {
  state.session = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function endSession() {
  clearSession();
  showLogin();
}

function hasStaffAccess() {
  const roles = (state.session && state.session.user && state.session.user.roles) || [];
  return roles.some((role) => STAFF_ROLES.includes(role));
}

function primaryRole() {
  const roles = (state.session && state.session.user && state.session.user.roles) || [];
  return STAFF_ROLES.find((role) => roles.includes(role)) || roles[0] || "—";
}

/* ------------------------------------------------------------ view state */

function showLogin() {
  $("login-view").hidden = false;
  $("panel-view").hidden = true;
  closeDetail();
  closeReject();
}

async function enterPanel() {
  $("login-view").hidden = true;
  $("panel-view").hidden = false;

  const user = (state.session && state.session.user) || {};
  $("account-name").textContent = user.name || user.email || "";
  $("account-role").textContent = primaryRole();

  await loadBookings();
}

/* ------------------------------------------------------------ book data */

async function loadBookings() {
  if (!state.session) return;

  const denied = !hasStaffAccess();
  $("access-warning").hidden = !denied;
  if (denied) {
    state.bookings = [];
    render();
    return;
  }

  state.loading = true;
  render();

  try {
    const params = new URLSearchParams({
      page: String(state.page),
      limit: String(PAGE_SIZE),
    });
    if (state.status) params.set("status", state.status);

    const data = await api(`/bookings?${params.toString()}`);
    state.bookings = Array.isArray(data.data) ? data.data : [];
    state.meta = data.meta || state.meta;
    $("list-error").hidden = true;
  } catch (error) {
    state.bookings = [];
    if (!state.session) return; // session ended → login screen is up
    if (error.status === 403) {
      $("access-warning").hidden = false;
    } else {
      $("list-error-text").textContent = error.message;
      $("list-error").hidden = false;
    }
  } finally {
    state.loading = false;
    render();
  }
}

function render() {
  const list = $("booking-list");
  const total = state.meta.total || 0;
  const totalPages = state.meta.totalPages || 1;

  $("loading-state").hidden = !state.loading;
  $("empty-state").hidden =
    state.loading || state.bookings.length > 0 || !hasStaffAccess();

  list.innerHTML = state.bookings.map(rowMarkup).join("");

  $("result-count").textContent = state.loading
    ? "Loading…"
    : `${total} booking${total === 1 ? "" : "s"}`;
  $("page-label").textContent = `Page ${state.page} of ${totalPages}`;
  $("prev-page").disabled = state.loading || state.page <= 1;
  $("next-page").disabled = state.loading || state.page >= totalPages;

  document.querySelectorAll("#status-filters .chip").forEach((chip) => {
    chip.classList.toggle("is-active", chip.dataset.status === state.status);
  });
}

function rowMarkup(booking) {
  const pending = booking.status === "PENDING";
  const customer = (booking.customer && booking.customer.name) || "—";
  const stylist = (booking.stylist && booking.stylist.name) || "—";

  return `
    <div class="row" role="listitem" tabindex="0" data-id="${esc(booking.id)}">
      <span class="code" data-label="Booking">${esc(booking.bookingCode)}</span>
      <span data-label="Customer">${esc(customer)}</span>
      <span data-label="Stylist">${esc(stylist)}</span>
      <span class="when" data-label="When">
        <strong>${esc(whenLine(booking))}</strong>
        <span class="sub">${esc(whenSubLine(booking))}</span>
      </span>
      <span class="num" data-label="Price">${esc(formatPrice(booking.totalPrice))}</span>
      <span class="status-cell" data-label="Status">
        <span class="status status-${esc(booking.status)}">${esc(
          statusLabel(booking.status),
        )}</span>
      </span>
      <span class="actions" data-label="Actions">
        ${
          pending
            ? `<button class="btn btn-small btn-primary" type="button" data-action="confirm" data-id="${esc(
                booking.id,
              )}">Confirm</button>
               <button class="btn btn-small btn-danger" type="button" data-action="reject" data-id="${esc(
                booking.id,
              )}">Reject</button>`
            : ""
        }
      </span>
    </div>`;
}

/* --------------------------------------------------------- detail modal */

function openDetail(id) {
  const booking = state.bookings.find((row) => row.id === id);
  if (!booking) return;
  state.detailId = id;

  $("detail-title").textContent = booking.bookingCode;

  const status = $("detail-status");
  status.className = `status status-${booking.status}`;
  status.textContent = statusLabel(booking.status);

  $("detail-body").innerHTML = detailMarkup(booking);

  const pending = booking.status === "PENDING";
  $("detail-confirm").hidden = !pending;
  $("detail-reject").hidden = !pending;

  $("detail-modal").hidden = false;
  const focusTarget = pending
    ? $("detail-confirm")
    : $("detail-modal").querySelector(".icon-btn");
  if (focusTarget) focusTarget.focus();
}

function detailMarkup(booking) {
  const customer = (booking.customer && booking.customer.name) || "—";
  const stylist = (booking.stylist && booking.stylist.name) || "—";
  const start = parseDate(booking.startsAt);
  const end = parseDate(booking.endsAt);
  const when = start
    ? `${dayFormat.format(start)} · ${timeFormat.format(start)}${
        end ? ` – ${timeFormat.format(end)}` : ""
      }`
    : "—";

  const notes = [];
  if (booking.customerNote) {
    notes.push(
      `<div class="detail-item full">
        <dt>Customer note</dt>
        <dd class="detail-note">${esc(booking.customerNote)}</dd>
      </div>`,
    );
  }
  if (booking.rejectionReason) {
    notes.push(
      `<div class="detail-item full">
        <dt>Rejection reason</dt>
        <dd class="detail-note reason">${esc(booking.rejectionReason)}</dd>
      </div>`,
    );
  }
  if (booking.cancellationReason) {
    notes.push(
      `<div class="detail-item full">
        <dt>Cancellation reason</dt>
        <dd class="detail-note reason">${esc(booking.cancellationReason)}</dd>
      </div>`,
    );
  }

  const items = (booking.items || [])
    .map(
      (item) => `<li>
        <span>
          <span class="item-name">${esc(item.serviceName)}</span>
          ${
            item.variantName
              ? `<span class="item-meta">${esc(item.variantName)}</span>`
              : ""
          }
        </span>
        <span class="item-price">
          ${esc(formatPrice(item.price))}
          <span class="item-meta">${esc(formatDuration(item.durationMinutes))}</span>
        </span>
      </li>`,
    )
    .join("");

  return `
    <dl class="detail-grid">
      <div class="detail-item">
        <dt>Customer</dt>
        <dd>${esc(customer)}</dd>
      </div>
      <div class="detail-item">
        <dt>Stylist</dt>
        <dd>${esc(stylist)}</dd>
      </div>
      <div class="detail-item full">
        <dt>When</dt>
        <dd>${esc(when)} <span class="muted">(${esc(
          formatDuration(booking.totalDuration),
        )})</span></dd>
      </div>
      <div class="detail-item">
        <dt>Total price</dt>
        <dd>${esc(formatPrice(booking.totalPrice))}</dd>
      </div>
      <div class="detail-item">
        <dt>Duration</dt>
        <dd>${esc(formatDuration(booking.totalDuration))}</dd>
      </div>
      ${notes.join("")}
    </dl>
    <p class="items-title">Services</p>
    <ul class="item-list">${items || '<li><span class="muted">No line items</span></li>'}</ul>`;
}

function closeDetail() {
  $("detail-modal").hidden = true;
  state.detailId = null;
}

/* -------------------------------------------------------- reject modal */

function openReject(id) {
  const booking = state.bookings.find((row) => row.id === id);
  state.rejectId = id;

  $("reject-title").textContent = booking
    ? booking.bookingCode
    : `Booking #${id}`;
  $("reject-reason").value = "";
  $("reject-count").textContent = "0 / 500";
  $("reject-error").hidden = true;
  $("reject-submit").disabled = true;

  $("reject-modal").hidden = false;
  $("reject-reason").focus();
}

function closeReject() {
  $("reject-modal").hidden = true;
  state.rejectId = null;
}

async function submitReject() {
  const id = state.rejectId;
  const reason = $("reject-reason").value.trim();
  if (!id) return;

  if (!reason) {
    $("reject-error").textContent = "A reason is required.";
    $("reject-error").hidden = false;
    return;
  }

  const button = $("reject-submit");
  button.disabled = true;
  $("reject-error").hidden = true;

  try {
    await api(`/bookings/${id}/reject`, {
      method: "PATCH",
      body: { reason },
    });
    closeReject();
    closeDetail();
    toast("Booking rejected");
    await loadBookings();
  } catch (error) {
    $("reject-error").textContent = error.message;
    $("reject-error").hidden = false;
    button.disabled = false;
  }
}

/* -------------------------------------------------------- actions */

async function confirmBooking(id) {
  try {
    await api(`/bookings/${id}/confirm`, { method: "PATCH" });
    closeDetail();
    toast("Booking confirmed");
    await loadBookings();
  } catch (error) {
    toast(error.message, true);
  }
}

function toast(message, isError) {
  const element = $("toast");
  element.textContent = message;
  element.classList.toggle("is-error", Boolean(isError));
  element.hidden = false;
  window.clearTimeout(toast._timer);
  toast._timer = window.setTimeout(() => {
    element.hidden = true;
  }, 3500);
}

/* --------------------------------------------------------- auth screens */

async function submitLogin(event) {
  event.preventDefault();

  const email = $("login-email").value.trim();
  const password = $("login-password").value;
  const errorBox = $("login-error");
  errorBox.hidden = true;

  if (!email || !password) {
    errorBox.textContent = "Enter your email and password.";
    errorBox.hidden = false;
    return;
  }

  const button = $("login-submit");
  button.disabled = true;
  button.textContent = "Signing in…";

  try {
    const response = await rawRequest("/auth/login", {
      method: "POST",
      body: { email, password },
    });
    if (!response.ok) throw await readError(response);

    const data = await response.json();
    saveSession(data);
    $("login-password").value = "";
    await enterPanel();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Sign in";
  }
}

async function signOut() {
  try {
    await api("/auth/logout", { method: "POST" });
  } catch {
    /* the local session is dropped either way */
  }
  clearSession();
  $("login-password").value = "";
  showLogin();
}

/* ------------------------------------------------------------- wiring */

function bindEvents() {
  $("login-form").addEventListener("submit", submitLogin);
  $("logout-btn").addEventListener("click", signOut);
  $("refresh-btn").addEventListener("click", loadBookings);
  $("list-retry").addEventListener("click", loadBookings);

  $("status-filters").addEventListener("click", (event) => {
    const chip = event.target.closest(".chip");
    if (!chip) return;
    state.status = chip.dataset.status || "";
    state.page = 1;
    void loadBookings();
  });

  $("prev-page").addEventListener("click", () => {
    if (state.page > 1) {
      state.page -= 1;
      void loadBookings();
    }
  });

  $("next-page").addEventListener("click", () => {
    if (state.page < (state.meta.totalPages || 1)) {
      state.page += 1;
      void loadBookings();
    }
  });

  $("booking-list").addEventListener("click", (event) => {
    const action = event.target.closest("[data-action]");
    if (action) {
      event.stopPropagation();
      const id = Number(action.dataset.id);
      if (action.dataset.action === "confirm") void confirmBooking(id);
      else openReject(id);
      return;
    }

    const row = event.target.closest(".row");
    if (row) openDetail(Number(row.dataset.id));
  });

  $("booking-list").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const row = event.target.closest(".row");
    if (!row) return;
    event.preventDefault();
    openDetail(Number(row.dataset.id));
  });

  $("detail-confirm").addEventListener("click", () => {
    if (state.detailId) void confirmBooking(state.detailId);
  });
  $("detail-reject").addEventListener("click", () => {
    if (state.detailId) openReject(state.detailId);
  });

  $("reject-reason").addEventListener("input", (event) => {
    const length = event.target.value.length;
    $("reject-count").textContent = `${length} / 500`;
    $("reject-submit").disabled = event.target.value.trim().length === 0;
  });
  $("reject-submit").addEventListener("click", submitReject);

  document.addEventListener("click", (event) => {
    const closer = event.target.closest("[data-close]");
    if (!closer) return;
    if (closer.dataset.close === "detail") closeDetail();
    else closeReject();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!$("reject-modal").hidden) closeReject();
    else if (!$("detail-modal").hidden) closeDetail();
  });
}

async function init() {
  bindEvents();

  const session = loadSession();
  if (!session) {
    showLogin();
    return;
  }

  state.session = session;
  try {
    const me = await api("/auth/me");
    // `api` may have refreshed the tokens already — merge into the live
    // session, never into the copy loaded before the call, or a rotated
    // refresh token would be written back (the API revokes on reuse).
    saveSession({
      ...state.session,
      user: { ...((state.session && state.session.user) || {}), ...me },
    });
    await enterPanel();
  } catch {
    // A dead session already redirected to the sign-in screen; anything
    // else (offline, server down) keeps the session and opens the panel,
    // where the list shows a retryable error.
    if (state.session) await enterPanel();
    else showLogin();
  }
}

document.addEventListener("DOMContentLoaded", init);
