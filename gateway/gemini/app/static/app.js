/* Bang quan tri Gemini Gateway */

const TOKEN_KEY = "gemini_admin_token";
let token = localStorage.getItem(TOKEN_KEY) || "";
let state = { models: [], keys: [], status: {}, providers: [], providerMeta: {} };

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* ---------------- helpers ---------------- */

function toast(msg, isError = false) {
  const el = $("#toast");
  el.textContent = msg;
  el.className = isError ? "show error" : "show";
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.className = ""), 3200);
}

async function api(path, options = {}) {
  const res = await fetch(`/admin/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Token": token,
      ...(options.headers || {}),
    },
  });
  // 401 o cac duong dan khac = token het han -> dang xuat.
  // Rieng /login va /account tu xu ly loi cua chinh no, khong duoc da nguoi dung ra ngoai.
  if (res.status === 401 && path !== "/login" && path !== "/account") {
    logout();
    throw new Error("Phiên đăng nhập đã hết hạn");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `Lỗi ${res.status}`);
  return data;
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

function fmtTime(ts) {
  return new Date(ts * 1000).toLocaleString("vi-VN");
}

function fmtUptime(sec) {
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`;
  const h = Math.floor(sec / 3600);
  return `${h}h ${Math.floor((sec % 3600) / 60)}m`;
}

function copy(text, label = "Đã copy") {
  navigator.clipboard.writeText(text).then(
    () => toast(label),
    () => toast("Trình duyệt chặn clipboard", true),
  );
}

/* ---------------- auth ---------------- */

function loginError(msg) {
  const box = $("#loginError");
  if (!msg) {
    box.hidden = true;
    return;
  }
  box.textContent = msg;
  box.hidden = false;
}

["#loginEmail", "#loginPass"].forEach((sel) =>
  $(sel).addEventListener("input", () => loginError("")),
);

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-eye]");
  if (!btn) return;
  const input = btn.parentElement.querySelector("input");
  if (!input) return;
  const shown = input.type === "text";
  input.type = shown ? "password" : "text";
  btn.classList.toggle("on", !shown);
  btn.setAttribute("aria-label", shown ? "Hiện giá trị" : "Ẩn giá trị");
  input.focus();
});

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#loginBtn");
  const email = $("#loginEmail").value.trim();
  const password = $("#loginPass").value;
  loginError("");

  if (!email || !password) {
    loginError("Nhập đủ email và mật khẩu.");
    (email ? $("#loginPass") : $("#loginEmail")).focus();
    return;
  }

  btn.disabled = true;
  btn.textContent = "Đang đăng nhập…";
  try {
    const data = await api("/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    token = data.token;
    localStorage.setItem(TOKEN_KEY, token);
    $("#loginPass").value = "";
    boot();
  } catch (err) {
    loginError(err.message);
    $("#loginPass").select();
  }
  btn.disabled = false;
  btn.textContent = "Đăng nhập";
});

function logout() {
  localStorage.removeItem(TOKEN_KEY);
  token = "";
  $("#app").style.display = "none";
  $("#login").style.display = "grid";
}

$("#btnLogout").addEventListener("click", async () => {
  try {
    await api("/logout", { method: "POST" });
  } catch (_) {
    /* bo qua */
  }
  logout();
});

/* ---------------- navigation ---------------- */

$$(".nav-item").forEach((btn) =>
  btn.addEventListener("click", () => {
    $$(".nav-item").forEach((b) => b.classList.remove("active"));
    $$(".page").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $(`#page-${btn.dataset.page}`).classList.add("active");
    if (btn.dataset.page === "logs") refreshStatus();
    if (btn.dataset.page === "sync") loadSyncPage();
    if (btn.dataset.page === "providers") refreshProviders();
  }),
);

/* ---------------- tabs (pham vi cuc bo) ----------------
   Moi thanh tab chi dieu khien cac .tab-panel trong dung hop chua cua no,
   nen nhieu thanh tab tren cung mot trang khong da nhau. */

function initTabs(tabsSelector, panelsContainerSelector) {
  const bar = document.querySelector(tabsSelector);
  const box = document.querySelector(panelsContainerSelector);
  if (!bar || !box) return;
  bar.addEventListener("click", (e) => {
    const tab = e.target.closest(".tab");
    if (!tab || !bar.contains(tab)) return;
    const panels = Array.from(box.querySelectorAll(".tab-panel"));
    const target = panels.find((p) => p.dataset.panel === tab.dataset.tab);
    if (!target) return;
    Array.from(bar.querySelectorAll(".tab")).forEach((t) => t.classList.remove("active"));
    panels.forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    target.classList.add("active");
  });
}

initTabs("#guideTabs", "#guidePanels");

/* ---------------- dashboard ---------------- */

const ENDPOINTS = [
  ["GET", "/health", "Kiểm tra tình trạng (không cần key)"],
  ["GET", "/v1/models", "Danh sách model chuẩn OpenAI"],
  ["POST", "/v1/chat/completions", "Chat — hỗ trợ stream, ảnh input"],
  ["GET", "/files/{tên}", "Ảnh/video do Gemini sinh ra"],
  ["GET", "/docs", "Swagger UI"],
];

function renderEndpoints() {
  const origin = window.location.origin;
  $("#endpointTable").innerHTML = ENDPOINTS.map(
    ([m, p, d]) => `<tr>
      <td><span class="pill ${m === "GET" ? "ok" : "warn"}">${m}</span></td>
      <td class="mono">${esc(origin)}${esc(p)}
        <button class="btn-ghost btn-sm" data-copy="${esc(origin + p)}">copy</button></td>
      <td style="color:var(--subdued)">${esc(d)}</td>
    </tr>`,
  ).join("");
}

async function refreshStatus() {
  let s;
  try {
    s = await api("/status");
  } catch (err) {
    toast(err.message, true);
    return;
  }
  state.status = s;
  state.models = s.models || [];

  const provs = s.providers || [];
  const readyProvs = provs.filter((p) => p.ready);
  const ok = s.ready && state.models.length > 0;
  const pill = $("#topStatus");
  pill.className = `pill ${ok ? "ok" : "err"}`;
  pill.innerHTML = `<span class="dot"></span>${ok ? "đang hoạt động" : "chưa sẵn sàng"}`;

  $("#topEmail").textContent = s.admin_email || "";
  if (document.activeElement !== $("#acEmail")) $("#acEmail").value = s.admin_email || "";

  $("#sStatus").textContent = ok ? "Hoạt động" : "Lỗi";
  $("#sStatusHint").textContent = s.ready ? "client Gemini đã khởi tạo" : "client chưa khởi tạo";
  $("#sTotal").textContent = s.total;
  $("#sSplit").textContent = `${s.success} thành công · ${s.failed} lỗi`;
  $("#sKeys").textContent = s.key_count;
  $("#sUptime").textContent = fmtUptime(s.uptime_seconds);

  // canh bao
  const alerts = [];
  const gemini = provs.find((p) => p.name === "gemini");
  if (gemini && gemini.enabled && !gemini.configured)
    alerts.push(
      `<div class="banner danger"><b>Chưa có cookie Gemini.</b> Vào mục <b>Kết nối Gemini</b> để dán cookie, nếu không mọi request sẽ trả lỗi 401.</div>`,
    );
  if (s.key_count === 0)
    alerts.push(
      `<div class="banner warn"><b>Chưa tạo API key.</b> Gateway đang mở cho mọi người gọi. Tạo key ở mục <b>API Keys</b> trước khi đưa ra Internet.</div>`,
    );
  if (s.last_error)
    alerts.push(`<div class="banner danger"><b>Lỗi kết nối:</b> ${esc(s.last_error)}</div>`);
  $("#alertArea").innerHTML = alerts.join("");

  renderModelGroups(s);

  // form cau hinh
  fillModelSelects();
  $("#setBaseUrl").value = s.public_base_url || window.location.origin;
  $("#setModel").value = s.default_model || "";

  updateProviderBadges(provs);
  renderLogs(s.logs || []);
}

function providerLabel(name) {
  const src = state.providers.length ? state.providers : state.status.providers || [];
  const hit = src.find((p) => p.name === name);
  return (hit && hit.label) || name;
}

function renderModelGroups(s) {
  const models = s.models || [];
  $("#modelList").innerHTML = models.length
    ? `<div class="chips">${models
        .map((m) => `<span class="pill ok mono chip">${esc(m)}</span>`)
        .join("")}</div>`
    : `<span class="empty">Chưa lấy được model — kiểm tra cookie</span>`;
}

function modelOptionsHtml(placeholder) {
  return (
    `<option value="">${esc(placeholder)}</option>` +
    (state.models || [])
      .map((m) => `<option value="${esc(m)}">${esc(m)}</option>`)
      .join("")
  );
}

function fillModelSelects() {
  const setSel = $("#setModel");
  const pgSel = $("#pgModel");
  const curSet = setSel.value;
  const curPg = pgSel.value;
  setSel.innerHTML = modelOptionsHtml("(theo mặc định của tài khoản)");
  setSel.value = curSet || state.status.default_model || "";
  pgSel.innerHTML = modelOptionsHtml("(mặc định)");
  pgSel.value = curPg || "";
}


function renderLogs(logs) {
  $("#logTable").innerHTML = logs.length
    ? logs
        .map(
          (l) => `<tr>
            <td>${fmtTime(l.ts)}</td>
            <td class="mono">${esc(l.model)}</td>
            <td><span class="pill ${l.status === "ok" ? "ok" : "err"}">${l.status === "ok" ? "thành công" : "lỗi"}</span></td>
            <td>${l.latency_ms} ms</td>
            <td style="color:var(--subdued);font-size:12.5px">${esc(l.detail)}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="empty">Chưa có yêu cầu nào</td></tr>`;
}

$("#btnRefreshLogs").addEventListener("click", refreshStatus);

/* ---------------- nha cung cap ---------------- */

function provStatus(p) {
  if (!p.enabled) return { cls: "warn", text: "Đang tắt" };
  if (p.ready) return { cls: "ok", text: "Sẵn sàng" };
  if (!p.configured) return { cls: "warn", text: "Chưa cấu hình" };
  return { cls: "err", text: "Chưa kết nối" };
}

function providerHelpHtml(name) {
  const tpl = document.getElementById(
    `tplHelp${name.charAt(0).toUpperCase()}${name.slice(1).toLowerCase()}`,
  );
  return tpl ? tpl.innerHTML : "";
}

function providerFieldHtml(p, f) {
  const id = `pf-${p.name}-${f.key}`;
  const cur = (p.fields || {})[f.key];
  const secret = !!f.secret;
  let help = f.help || "";
  if (secret)
    help = help
      ? `${help} · Để trống = giữ nguyên giá trị cũ.`
      : "Để trống = giữ nguyên giá trị cũ.";
  const helpHtml = help ? `<div class="help">${esc(help)}</div>` : "";

  // cong tac bat/tat
  if (f.type === "checkbox") {
    return `<div class="field">
      <label class="switch"><input type="checkbox" id="${esc(id)}" data-key="${esc(f.key)}" data-ftype="checkbox" ${cur ? "checked" : ""} /> <span>${esc(f.label)}</span></label>
      ${helpHtml}
    </div>`;
  }

  let ctrl;
  if (f.type === "select") {
    const opts = (f.options || [])
      .map((o) => {
        const v = o && typeof o === "object" ? o.value : o;
        const l = o && typeof o === "object" ? o.label || o.value : o;
        return `<option value="${esc(v)}"${String(cur ?? "") === String(v) ? " selected" : ""}>${esc(l)}</option>`;
      })
      .join("");
    ctrl = `<select id="${esc(id)}" data-key="${esc(f.key)}" data-ftype="select">${opts}</select>`;
  } else if (f.type === "textarea") {
    const val = Array.isArray(cur) ? cur.join("\n") : (cur ?? "");
    ctrl = `<div class="control"><textarea id="${esc(id)}" data-key="${esc(f.key)}" data-ftype="textarea" class="mono" placeholder="${esc(f.placeholder || "")}">${esc(val)}</textarea></div>`;
  } else {
    // truong bi mat luon la o password rong, placeholder la gia tri da che
    const isPass = secret || f.type === "password";
    const val = secret ? "" : (cur ?? "");
    const ph = secret && cur ? String(cur) : f.placeholder || "";
    const eye = isPass
      ? `<button type="button" class="eye" data-eye aria-label="Hiện giá trị"><svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`
      : "";
    const icon = isPass
      ? `<svg class="ico" viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`
      : `<svg class="ico" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10"/></svg>`;
    ctrl = `<div class="control">${icon}<input type="${isPass ? "password" : "text"}" id="${esc(id)}" data-key="${esc(f.key)}" data-ftype="${secret ? "secret" : "text"}" class="mono" value="${esc(val)}" placeholder="${esc(ph)}" autocomplete="off" />${eye}</div>`;
  }

  return `<div class="field">
    <label for="${esc(id)}">${esc(f.label)}</label>
    ${ctrl}
    ${helpHtml}
  </div>`;
}

function providerPanelHtml(p, active) {
  const st = provStatus(p);
  const models = (p.models || []).length
    ? `<div class="chips">${p.models.map((m) => `<span class="pill ok mono chip">${esc(m)}</span>`).join("")}</div>`
    : `<div class="muted-note">Chưa có model — dán cookie rồi bấm <b>Kiểm tra kết nối</b>.</div>`;

  return `<div class="tab-panel${active ? " active" : ""}" data-panel="${esc(p.name)}">
    <div class="prov-top">
      <span class="pill ${st.cls}" data-prov-pill="${esc(p.name)}"><span class="dot"></span>${esc(st.text)}</span>
      <span class="grow"></span>
    </div>
    ${p.last_error ? `<div class="banner danger"><b>Lỗi gần nhất:</b> ${esc(p.last_error)}</div>` : ""}
    <div class="grid-fields">
      <div>
        <form data-prov-form="${esc(p.name)}">
          ${(p.schema || []).map((f) => providerFieldHtml(p, f)).join("")}
          <div class="btn-row" style="margin-top:16px">
            <button class="btn btn-primary" type="submit">Lưu &amp; kết nối</button>
            <button class="btn" type="button" data-prov-test="${esc(p.name)}">Kiểm tra kết nối</button>
          </div>
        </form>
      </div>
      <div>
        ${providerHelpHtml(p.name)}
        <h4 class="prov-h">Model của ${esc(p.label)}</h4>
        ${models}
      </div>
    </div>
  </div>`;
}

async function refreshProviders() {
  let d;
  try {
    d = await api("/providers");
  } catch (err) {
    toast(err.message, true);
    return;
  }
  state.providerMeta = d;
  const byName = {};
  (d.providers || []).forEach((p) => (byName[p.name] = p));
  const order = (d.order || []).length ? d.order : Object.keys(byName);
  const list = order.map((n) => byName[n]).filter(Boolean);
  state.providers = list;

  const box = $("#providerPanels");
  box.innerHTML = list.length
    ? list.map((p) => providerPanelHtml(p, true)).join("")
    : `<div class="empty">Không tải được cấu hình</div>`;
}

/* Cap nhat pill/cham trang thai ma khong ve lai form (tranh mat noi dung dang go) */
function updateProviderBadges(provs) {
  (provs || []).forEach((p) => {
    const st = provStatus(p);
    const pill = document.querySelector(`[data-prov-pill="${CSS.escape(p.name)}"]`);
    if (pill) {
      pill.className = `pill ${st.cls}`;
      pill.innerHTML = `<span class="dot"></span>${esc(st.text)}`;
    }
  });
}

function collectProviderValues(form) {
  const values = {};
  Array.from(form.querySelectorAll("[data-key]")).forEach((el) => {
    const key = el.dataset.key;
    if (el.dataset.ftype === "checkbox") {
      values[key] = el.checked;
      return;
    }
    const v = el.value;
    // o bi mat de trong => bo qua, server giu nguyen gia tri cu
    if (el.dataset.ftype === "secret" && !v.trim()) return;
    values[key] = v;
  });
  return values;
}

$("#providerPanels").addEventListener("submit", async (e) => {
  const form = e.target.closest("form[data-prov-form]");
  if (!form) return;
  e.preventDefault();
  const name = form.dataset.provForm;
  const btn = form.querySelector('button[type="submit"]');
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Đang kết nối…";
  try {
    const res = await api(`/providers/${encodeURIComponent(name)}/config`, {
      method: "POST",
      body: JSON.stringify({ values: collectProviderValues(form), reconnect: true }),
    });
    if (res.ok) toast(`Đã lưu · ${(res.models || []).length} model khả dụng`);
    else toast(res.error || "Kết nối thất bại", true);
  } catch (err) {
    toast(err.message, true);
  }
  btn.disabled = false;
  btn.textContent = old;
  await refreshProviders();
  await refreshStatus();
});

$("#providerPanels").addEventListener("click", async (e) => {
  const testBtn = e.target.closest("[data-prov-test]");
  if (!testBtn) return;
  const name = testBtn.dataset.provTest;
  const old = testBtn.textContent;
  testBtn.disabled = true;
  testBtn.textContent = "Đang kiểm tra…";
  try {
    const res = await api(`/providers/${encodeURIComponent(name)}/reconnect`, { method: "POST" });
    toast(
      res.ok ? `Đã kết nối · ${(res.models || []).length} model` : res.error || "Thất bại",
      !res.ok,
    );
  } catch (err) {
    toast(err.message, true);
  }
  testBtn.disabled = false;
  testBtn.textContent = old;
  await refreshProviders();
  await refreshStatus();
});

$("#providerPanels").addEventListener("change", async (e) => {
  const sw = e.target.closest("[data-prov-enabled]");
  if (!sw) return;
  const name = sw.dataset.provEnabled;
  const enabled = sw.checked;
  sw.disabled = true;
  try {
    await api(`/providers/${encodeURIComponent(name)}/enabled`, {
      method: "POST",
      body: JSON.stringify({ enabled }),
    });
    toast(enabled ? `Đã bật ${providerLabel(name)}` : `Đã tắt ${providerLabel(name)}`);
  } catch (err) {
    toast(err.message, true);
    sw.checked = !enabled;
  }
  sw.disabled = false;
  await refreshProviders();
  await refreshStatus();
});

async function reconnect() {
  toast("Đang kết nối lại…");
  try {
    const res = await api("/reconnect", { method: "POST" });
    toast(res.ok ? `Đã kết nối · ${res.models.length} model` : res.error || "Thất bại", !res.ok);
    await refreshStatus();
    await refreshProviders();
  } catch (err) {
    toast(err.message, true);
  }
}

$("#btnReconnect").addEventListener("click", reconnect);

/* ---------------- keys ---------------- */

async function refreshKeys() {
  try {
    state.keys = await api("/keys");
  } catch (err) {
    toast(err.message, true);
    return;
  }
  $("#noKeyWarn").style.display = state.keys.length ? "none" : "block";
  $("#keyTable").innerHTML = state.keys.length
    ? state.keys
        .map(
          (k) => `<tr>
            <td><b>${esc(k.name)}</b></td>
            <td class="mono">${esc(k.key.slice(0, 16))}…${esc(k.key.slice(-6))}
              <button class="btn-ghost btn-sm" data-copy="${esc(k.key)}">copy</button></td>
            <td style="color:var(--subdued)">${fmtTime(k.created)}</td>
            <td><button class="btn btn-sm" data-delkey="${esc(k.id)}">Xoá</button></td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="empty">Chưa có key nào</td></tr>`;
  fillGuideKeys();
}

$("#btnNewKey").addEventListener("click", async () => {
  const name = prompt("Đặt tên cho key (ví dụ: n8n-production):", "key-moi");
  if (name === null) return;
  try {
    const k = await api("/keys", { method: "POST", body: JSON.stringify({ name }) });
    await refreshKeys();
    await refreshStatus();
    copy(k.key, "Đã tạo và copy key vào clipboard");
  } catch (err) {
    toast(err.message, true);
  }
});

document.addEventListener("click", async (e) => {
  const copyBtn = e.target.closest("[data-copy]");
  if (copyBtn) return copy(copyBtn.dataset.copy);

  const delBtn = e.target.closest("[data-delkey]");
  if (delBtn) {
    if (!confirm("Xoá key này? Ứng dụng đang dùng nó sẽ mất quyền truy cập.")) return;
    try {
      await api(`/keys/${delBtn.dataset.delkey}`, { method: "DELETE" });
      toast("Đã xoá key");
      await refreshKeys();
      await refreshStatus();
    } catch (err) {
      toast(err.message, true);
    }
  }

  const codeCopy = e.target.closest(".code .copy");
  if (codeCopy) copy(codeCopy.parentElement.dataset.raw || codeCopy.parentElement.textContent);
});

/* ---------------- settings ---------------- */

$("#settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/settings", {
      method: "POST",
      body: JSON.stringify({
        default_model: $("#setModel").value,
        public_base_url: $("#setBaseUrl").value.trim(),
      }),
    });
    if (dp && dp !== state.status.default_provider) {
    }
    toast("Đã lưu cấu hình");
    refreshStatus();
  } catch (err) {
    toast(err.message, true);
  }
});

$("#accountForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const res = await api("/account", {
      method: "POST",
      body: JSON.stringify({
        current: $("#acCur").value,
        email: $("#acEmail").value.trim(),
        new: $("#acNew").value,
      }),
    });
    $("#acCur").value = "";
    $("#acNew").value = "";
    if (res.password_changed) {
      toast("Đã đổi mật khẩu — vui lòng đăng nhập lại");
      setTimeout(logout, 1200);
    } else {
      toast(`Đã cập nhật email: ${res.email}`);
      refreshStatus();
    }
  } catch (err) {
    toast(err.message, true);
  }
});

/* ---------------- guide ---------------- */

function fillGuideKeys() {
  const sel = $("#gKey");
  sel.innerHTML = state.keys.length
    ? state.keys.map((k) => `<option value="${esc(k.key)}">${esc(k.name)}</option>`).join("")
    : `<option value="">(chưa có key — hãy tạo ở mục API Keys)</option>`;
  renderGuide();
}

function renderGuide() {
  const base = `${window.location.origin}/v1`;
  const key = $("#gKey").value || "YOUR_API_KEY";
  const model = state.models[0] || "gemini-pro";

  $("#gBase").value = base;
  $("#tBase").textContent = base;
  $("#tKey").textContent = key;
  $("#tModels").textContent = state.models.join(", ") || "—";
  $("#n8nBase").textContent = base;
  $("#n8nModel").textContent = model;
  $("#hostOnly").textContent = window.location.origin;

  $$(".code[data-tpl]").forEach((el) => {
    if (!el._tpl) el._tpl = el.textContent;
    const text = el._tpl
      .replaceAll("__BASE__", base)
      .replaceAll("__KEY__", key)
      .replaceAll("__MODEL__", model);
    el.dataset.raw = text;
    el.textContent = text;
    const btn = document.createElement("button");
    btn.className = "copy";
    btn.textContent = "copy";
    el.appendChild(btn);
  });
}

$("#gKey").addEventListener("change", renderGuide);

/* ---------------- playground ---------------- */

$("#btnSend").addEventListener("click", async () => {
  const btn = $("#btnSend");
  const prompt = $("#pgPrompt").value.trim();
  if (!prompt) return toast("Nhập câu hỏi đã", true);
  btn.disabled = true;
  btn.textContent = "Đang gửi…";
  $("#pgOut").textContent = "…";
  $("#pgLatency").textContent = "";
  try {
    const sel = $("#pgModel");
    const opt = sel.selectedOptions[0];
    const res = await api("/playground", {
      method: "POST",
      body: JSON.stringify({
        prompt,
        model: sel.value,
        provider: (opt && opt.dataset.provider) || "",
      }),
    });
    $("#pgOut").textContent = res.text || "(trống)";
    $("#pgLatency").textContent = `${res.latency_ms} ms`;
    $("#pgAnsBy").style.display = "block";
  } catch (err) {
    $("#pgOut").textContent = `Lỗi: ${err.message}`;
  }
  btn.disabled = false;
  btn.textContent = "Gửi";
  refreshStatus();
});

/* ---------------- boot ---------------- */

async function boot() {
  $("#login").style.display = "none";
  $("#app").style.display = "block";
  renderEndpoints();
  await refreshStatus();
  await refreshProviders();
  await refreshKeys();
  setInterval(refreshStatus, 20000);
}

if (token) {
  api("/status")
    .then(boot)
    .catch(() => logout());
}

/* ---------------- dong bo cookie (PostgreSQL + extension) ---------------- */

let dbLoaded = false;

async function loadSyncPage() {
  try {
    const [db, ext] = await Promise.all([api("/database"), api("/extension")]);
    renderDb(db);
    $("#extUrl").value = ext.endpoint.replace("/api/extension/cookies", "");
    $("#extToken").value = ext.token;
    dbLoaded = true;
  } catch (err) {
    toast(err.message, true);
  }
}

function renderDb(db) {
  const pill = $("#dbPill");
  const on = db.enabled;
  pill.className = `pill ${on && db.connected ? "ok" : on ? "err" : "warn"}`;
  pill.innerHTML = `<span class="dot"></span>${
    on ? (db.connected ? "Đã kết nối" : "Chưa kết nối được") : "Đang tắt"
  }`;
  $("#dbState").textContent = db.last_error
    ? db.last_error
    : db.dsn_set
      ? db.dsn
      : "Chưa cấu hình chuỗi kết nối";

  if (document.activeElement?.id !== "dbEnabled") $("#dbEnabled").checked = !!db.enabled;
  if (document.activeElement?.id !== "dbAccount") $("#dbAccount").value = db.account || "default";
  if (document.activeElement?.id !== "dbPoll") $("#dbPoll").value = db.poll_seconds || 300;
  if (document.activeElement?.id !== "dbAutoReconnect")
    $("#dbAutoReconnect").checked = db.auto_reconnect !== false;
  $("#dbDsn").placeholder = db.dsn_set ? db.dsn : "postgresql://user:pass@host:5432/dbname";

  const ls = db.last_sync || {};
  $("#syncStamp").textContent = ls.at
    ? `Lần đồng bộ gần nhất: ${fmtTime(ls.at)} — ${ls.result}${ls.source ? ` (nguồn: ${ls.source})` : ""}`
    : "Chưa đồng bộ lần nào";

  const r = db.row;
  $("#dbRow").innerHTML = r
    ? [
        ["Tài khoản", esc(r.account)],
        ["__Secure-1PSID", `<span class="mono">${esc(r.secure_1psid || "—")}</span>`],
        ["__Secure-1PSIDTS", `<span class="mono">${esc(r.secure_1psidts || "—")}</span>`],
        ["Nguồn", esc(r.source || "—")],
        ["Trình duyệt", esc(r.browser || "—")],
        ["Cập nhật lúc", esc(new Date(r.updated_at).toLocaleString("vi-VN"))],
      ]
        .map(([k, v]) => `<tr><td style="width:190px"><b>${k}</b></td><td>${v}</td></tr>`)
        .join("")
    : `<tr><td class="empty" colspan="2">${
        db.connected ? "Chưa có cookie nào trong bảng" : "Chưa kết nối cơ sở dữ liệu"
      }</td></tr>`;
}

$("#dbForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  btn.disabled = true;
  btn.textContent = "Đang lưu…";
  try {
    const res = await api("/database", {
      method: "POST",
      body: JSON.stringify({
        enabled: $("#dbEnabled").checked,
        dsn: $("#dbDsn").value.trim(),
        account: $("#dbAccount").value.trim() || "default",
        auto_reconnect: $("#dbAutoReconnect").checked,
        poll_seconds: Number($("#dbPoll").value) || 300,
      }),
    });
    $("#dbDsn").value = "";
    toast(res.ok ? "Đã lưu cấu hình cơ sở dữ liệu" : res.error || "Không kết nối được", !res.ok);
    renderDb(res);
  } catch (err) {
    toast(err.message, true);
  }
  btn.disabled = false;
  btn.textContent = "Lưu & kết nối";
});

$("#btnDbTest").addEventListener("click", async () => {
  const btn = $("#btnDbTest");
  btn.disabled = true;
  btn.textContent = "Đang thử…";
  try {
    const res = await api("/database/test", {
      method: "POST",
      body: JSON.stringify({ dsn: $("#dbDsn").value.trim() }),
    });
    toast(
      res.ok ? `Kết nối được · PostgreSQL ${res.version} · CSDL ${res.database}` : res.error,
      !res.ok,
    );
  } catch (err) {
    toast(err.message, true);
  }
  btn.disabled = false;
  btn.textContent = "Kiểm tra kết nối";
});

$("#btnDbPull").addEventListener("click", async () => {
  const btn = $("#btnDbPull");
  btn.disabled = true;
  btn.textContent = "Đang lấy…";
  try {
    const res = await api("/database/pull", { method: "POST" });
    toast(
      res.changed
        ? `Đã lấy cookie mới${res.reconnected ? " và kết nối lại" : ""} · ${(res.models || []).length} model`
        : "Cookie trong cơ sở dữ liệu giống cookie đang dùng",
    );
    loadSyncPage();
    refreshStatus();
  } catch (err) {
    toast(err.message, true);
  }
  btn.disabled = false;
  btn.textContent = "Lấy cookie về ngay";
});

$("#btnRotateToken").addEventListener("click", async () => {
  if (!confirm("Đổi token mới? Extension đang dùng token cũ sẽ ngừng hoạt động cho tới khi bạn cập nhật.")) return;
  try {
    const res = await api("/extension/rotate", { method: "POST" });
    $("#extToken").value = res.token;
    copy(res.token, "Đã tạo token mới và copy vào clipboard");
  } catch (err) {
    toast(err.message, true);
  }
});

$("#btnCopyUrl").addEventListener("click", () => copy($("#extUrl").value, "Đã copy địa chỉ gateway"));
$("#btnCopyToken").addEventListener("click", () => copy($("#extToken").value, "Đã copy token"));
