
(() => {
  "use strict";

  const KEY = "__RG_REQUEST_PRO_V1__";

  if (window[KEY]) {
    window[KEY].toggle();
    return;
  }

  const state = {
    logs: [],
    seq: 0,
    filter: "ALL",
    search: "",
    selected: null,
    paused: false,
    minimized: false
  };

  const SECRET = /authorization|cookie|set-cookie|token|secret|api.?key|password|passwd|session|jwt|csrf|xsrf/i;

  function cleanObject(obj) {
    if (Array.isArray(obj)) return obj.map(cleanObject);
    if (!obj || typeof obj !== "object") return obj;

    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = SECRET.test(k)
        ? "[MASKED]"
        : (v && typeof v === "object" ? cleanObject(v) : v);
    }
    return out;
  }

  function safeText(value) {
    const s = String(value ?? "");
    try {
      return JSON.stringify(cleanObject(JSON.parse(s)), null, 2).slice(0, 20000);
    } catch {
      return s.replace(
        /([?&](?:access_token|token|api_key|apikey|password|secret|session)=)[^&\s]*/ig,
        "$1[MASKED]"
      ).slice(0, 20000);
    }
  }

  function safeBody(body) {
    if (body == null) return "";

    if (typeof body === "string") return safeText(body);

    if (body instanceof URLSearchParams) {
      const out = new URLSearchParams();
      body.forEach((v, k) =>
        out.append(k, SECRET.test(k) ? "[MASKED]" : v)
      );
      return out.toString();
    }

    if (body instanceof FormData) {
      const out = {};
      body.forEach((v, k) => {
        out[k] = SECRET.test(k)
          ? "[MASKED]"
          : (v instanceof File ? `[File: ${v.name}]` : String(v).slice(0, 1000));
      });
      return out;
    }

    if (body instanceof Blob) return `[Blob: ${body.type}, ${body.size} bytes]`;

    if (body instanceof ArrayBuffer) return `[ArrayBuffer: ${body.byteLength} bytes]`;

    try {
      return safeText(JSON.stringify(body));
    } catch {
      return "[Body unavailable]";
    }
  }

  function safeUrl(raw) {
    try {
      const u = new URL(raw, location.href);
      [...u.searchParams.keys()].forEach(k => {
        if (SECRET.test(k)) u.searchParams.set(k, "[MASKED]");
      });
      return u.href;
    } catch {
      return String(raw);
    }
  }

  function headersObject(headers) {
    const out = {};

    try {
      if (headers instanceof Headers) {
        headers.forEach((v, k) => {
          out[k] = SECRET.test(k) ? "[MASKED]" : v;
        });
      } else if (Array.isArray(headers)) {
        headers.forEach(([k, v]) => {
          out[k] = SECRET.test(k) ? "[MASKED]" : v;
        });
      } else if (headers) {
        Object.entries(headers).forEach(([k, v]) => {
          out[k] = SECRET.test(k) ? "[MASKED]" : v;
        });
      }
    } catch {}

    return out;
  }

  function add(entry) {
    if (state.paused) return;

    entry.id = ++state.seq;
    entry.time = new Date().toISOString();

    state.logs.unshift(entry);

    if (state.logs.length > 500) {
      state.logs.pop();
    }

    render();
  }

  // FETCH MONITOR

  const originalFetch = window.fetch;

  window.fetch = function(input, init) {
    const opts = init || {};

    const url = safeUrl(
      typeof input === "string" || input instanceof URL
        ? input
        : input.url
    );

    const method = String(
      opts.method || (input && input.method) || "GET"
    ).toUpperCase();

    const headers = headersObject(
      opts.headers || (input && input.headers)
    );

    const body = safeBody(opts.body);
    const started = performance.now();

    return originalFetch.apply(this, arguments)
      .then(async response => {

        let responseBody = "";

        try {
          responseBody = safeText(await response.clone().text());
        } catch {
          responseBody = "[Response unavailable]";
        }

        add({
          type: "FETCH",
          method,
          url,
          status: response.status,
          ok: response.ok,
          duration: Math.round(performance.now() - started),
          headers,
          body,
          responseHeaders: headersObject(response.headers),
          response: responseBody
        });

        return response;

      })
      .catch(error => {

        add({
          type: "FETCH",
          method,
          url,
          status: "ERROR",
          ok: false,
          duration: Math.round(performance.now() - started),
          headers,
          body,
          response: String(error)
        });

        throw error;
      });
  };

  // XHR MONITOR

  const xp = XMLHttpRequest.prototype;

  const originalOpen = xp.open;
  const originalSend = xp.send;
  const originalSetHeader = xp.setRequestHeader;

  xp.open = function(method, url) {
    this.__rgMeta = {
      method: String(method || "GET").toUpperCase(),
      url: safeUrl(url),
      headers: {}
    };

    return originalOpen.apply(this, arguments);
  };

  xp.setRequestHeader = function(name, value) {
    if (this.__rgMeta) {
      this.__rgMeta.headers[name] = SECRET.test(name)
        ? "[MASKED]"
        : String(value);
    }

    return originalSetHeader.apply(this, arguments);
  };

  xp.send = function(body) {
    const xhr = this;

    const meta = xhr.__rgMeta || {
      method: "UNKNOWN",
      url: "",
      headers: {}
    };

    const started = performance.now();

    xhr.addEventListener("loadend", function() {

      let responseBody = "";

      try {
        if (xhr.responseType === "" || xhr.responseType === "text") {
          responseBody = safeText(xhr.responseText);
        } else if (xhr.responseType === "json") {
          responseBody = JSON.stringify(
            cleanObject(xhr.response),
            null,
            2
          );
        } else {
          responseBody = `[${xhr.responseType || "binary"} response]`;
        }
      } catch {
        responseBody = "[Response unavailable]";
      }

      const responseHeaders = {};

      try {
        xhr.getAllResponseHeaders()
          .trim()
          .split(/[\r\n]+/)
          .filter(Boolean)
          .forEach(line => {
            const i = line.indexOf(":");

            if (i > 0) {
              const k = line.slice(0, i).trim();
              const v = line.slice(i + 1).trim();

              responseHeaders[k] = SECRET.test(k)
                ? "[MASKED]"
                : v;
            }
          });
      } catch {}

      add({
        type: "XHR",
        method: meta.method,
        url: meta.url,
        status: xhr.status || "ERROR",
        ok: xhr.status >= 200 && xhr.status < 400,
        duration: Math.round(performance.now() - started),
        headers: meta.headers,
        body: safeBody(body),
        responseHeaders,
        response: String(responseBody).slice(0, 20000)
      });

    }, { once: true });

    return originalSend.apply(this, arguments);
  };

  // DASHBOARD

  const host = document.createElement("div");

  host.id = "rg-request-pro-host";

  host.style.cssText =
    "all:initial;position:fixed;inset:0;z-index:2147483647";

  document.documentElement.appendChild(host);

  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `
  <style>
  *{box-sizing:border-box}

  .panel{
    position:fixed;
    inset:8px;
    background:#0b1120;
    color:#e5edf8;
    border:1px solid #2b3b55;
    border-radius:16px;
    font:13px system-ui,Arial;
    display:flex;
    flex-direction:column;
    overflow:hidden;
    box-shadow:0 18px 70px #000b
  }

  header{
    padding:13px 14px;
    background:#111d30;
    display:flex;
    align-items:center;
    justify-content:space-between;
    border-bottom:1px solid #293950;
    gap:8px
  }

  .brand{font-size:16px;font-weight:850}
  .brand span{color:#38bdf8}

  .actions,.tools{display:flex;gap:6px;flex-wrap:wrap}

  button,input,select{
    font:inherit;
    color:#e5edf8;
    background:#17243a;
    border:1px solid #354761;
    border-radius:8px;
    padding:9px
  }

  button{cursor:pointer}
  button:active{opacity:.7}

  .stats{
    display:grid;
    grid-template-columns:repeat(3,1fr);
    gap:7px;
    padding:10px
  }

  .stat{
    background:#121e31;
    border:1px solid #293950;
    padding:9px;
    border-radius:10px
  }

  .stat b{display:block;font-size:19px;margin-bottom:3px}
  .muted{color:#91a4be;font-size:11px}

  .tools{padding:0 10px 10px}
  .tools input{flex:1;min-width:110px}
  .tools select{max-width:125px}

  .main{
    flex:1;
    min-height:0;
    display:grid;
    grid-template-columns:minmax(0,1fr) minmax(0,1fr);
    gap:8px;
    padding:0 10px 10px
  }

  .list,.detail{
    min-height:0;
    overflow:auto;
    background:#101a2b;
    border:1px solid #293950;
    border-radius:10px
  }

  .item{
    padding:10px;
    border-bottom:1px solid #293950;
    cursor:pointer
  }

  .item.active{background:#1b304b}
  .url{word-break:break-all;margin:5px 0;color:#d5e4f6;font-size:11px}
  .method{color:#7dd3fc;font-weight:750}
  .good{color:#4ade80}
  .bad{color:#fb7185}

  .detail{padding:11px;word-break:break-word}
  .detail h3{font-size:12px;color:#7dd3fc;margin:14px 0 5px}

  pre{
    white-space:pre-wrap;
    overflow-wrap:anywhere;
    background:#091321;
    padding:9px;
    border-radius:7px;
    color:#d5e4f6;
    font-size:11px;
    margin:0
  }

  .empty{padding:20px;color:#91a4be;text-align:center}
  .hidden{display:none!important}

  footer{
    padding:8px 12px;
    color:#91a4be;
    background:#111d30;
    font-size:10px;
    border-top:1px solid #293950
  }

  @media(max-width:650px){
    .panel{inset:0;border-radius:0}
    .main{
      grid-template-columns:1fr;
      grid-template-rows:42% 58%;
      gap:7px
    }
    .stats{padding:7px}
    .tools{padding:0 7px 7px}
  }
  </style>

  <section class="panel">

    <header>
      <div class="brand">RG <span>REQUEST PRO</span></div>

      <div class="actions">
        <button id="pause">Pause</button>
        <button id="min">—</button>
        <button id="close">✕</button>
      </div>
    </header>

    <div id="content" style="display:flex;flex-direction:column;flex:1;min-height:0">

      <div class="stats">
        <div class="stat">
          <b id="total">0</b>
          <span class="muted">Total</span>
        </div>

        <div class="stat">
          <b class="good" id="success">0</b>
          <span class="muted">Success</span>
        </div>

        <div class="stat">
          <b class="bad" id="errors">0</b>
          <span class="muted">Errors</span>
        </div>
      </div>

      <div class="tools">
        <input id="search" placeholder="Search URL / method...">

        <select id="filter">
          <option>ALL</option>
          <option>FETCH</option>
          <option>XHR</option>
          <option>GET</option>
          <option>POST</option>
          <option>PUT</option>
          <option>PATCH</option>
          <option>DELETE</option>
          <option>ERROR</option>
        </select>

        <button id="export">Export JSON</button>
        <button id="clear">Clear</button>
      </div>

      <div class="main">
        <div class="list" id="list">
          <div class="empty">Waiting for requests...</div>
        </div>

        <div class="detail" id="detail">
          <div class="empty">Select a request to inspect details.</div>
        </div>
      </div>

    </div>

    <footer>
      LOCAL PAGE MONITOR · FETCH + XHR · Sensitive fields masked · 500-entry limit
    </footer>

  </section>
  `;

  const $ = id => root.getElementById(id);

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;",
      "<":"&lt;",
      ">":"&gt;",
      '"':"&quot;",
      "'":"&#39;"
    }[c]));

  // DETAILS VIEW

  function renderDetail() {
    const x = state.logs.find(item => item.id === state.selected);

    if (!x) {
      $("detail").innerHTML =
        '<div class="empty">Select a request to inspect details.</div>';
      return;
    }

    const block = (title, value) =>
      `<h3>${title}</h3><pre>${esc(
        typeof value === "string"
          ? value
          : JSON.stringify(value, null, 2) ?? ""
      )}</pre>`;

    $("detail").innerHTML = `
      <b>${esc(x.method)} ·
      <span class="${x.ok ? "good":"bad"}">${esc(x.status)}</span></b>

      <p class="muted">
        ${esc(x.type)} · ${x.duration} ms · ${esc(x.time)}
      </p>

      ${block("REQUEST URL",x.url)}
      ${block("REQUEST HEADERS",x.headers)}
      ${block("REQUEST PAYLOAD",x.body)}
      ${block("RESPONSE HEADERS",x.responseHeaders || {})}
      ${block("RESPONSE BODY",x.response)}

      <div class="tools" style="padding:10px 0 0">
        <button id="copyurl">Copy URL</button>
        <button id="copyall">Copy details</button>
      </div>
    `;

    $("copyurl").onclick = () => copy(x.url);
    $("copyall").onclick = () => copy(JSON.stringify(x,null,2));
  }

  // MAIN RENDER

  function render() {
    $("total").textContent = state.logs.length;

    $("success").textContent =
      state.logs.filter(x => x.ok).length;

    $("errors").textContent =
      state.logs.filter(x => !x.ok).length;

    const q = state.search.toLowerCase();

    const rows = state.logs.filter(x => {
      const matches =
        state.filter === "ALL" ||
        x.type === state.filter ||
        x.method === state.filter ||
        (state.filter === "ERROR" && !x.ok);

      return matches &&
        (!q || `${x.url} ${x.method} ${x.status}`
          .toLowerCase().includes(q));
    });

    $("list").innerHTML = rows.length
      ? rows.map(x => `
        <div class="item ${state.selected === x.id ? "active" : ""}"
             data-id="${x.id}">

          <div>
            <span class="method">${esc(x.method)}</span>
            ·
            <b class="${x.ok ? "good":"bad"}">${esc(x.status)}</b>
          </div>

          <div class="url">${esc(x.url)}</div>

          <div class="muted">
            ${esc(x.type)} · ${x.duration} ms
          </div>

        </div>
      `).join("")
      : '<div class="empty">No matching requests</div>';

    $("list").querySelectorAll("[data-id]").forEach(el => {
      el.onclick = () => {
        state.selected = Number(el.dataset.id);
        render();
      };
    });

    if (state.selected &&
        !state.logs.some(x => x.id === state.selected)) {
      state.selected = null;
    }

    renderDetail();
  }

  // COPY

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      alert("Copied to clipboard!");
    } catch {
      prompt("Copy text:",value);
    }
  }

  // SEARCH AND FILTER

  $("search").oninput = e => {
    state.search = e.target.value;
    render();
  };

  $("filter").onchange = e => {
    state.filter = e.target.value;
    render();
  };

  // CLEAR

  $("clear").onclick = () => {
    state.logs = [];
    state.selected = null;
    render();
  };

  // PAUSE / RESUME

  $("pause").onclick = () => {
    state.paused = !state.paused;

    $("pause").textContent =
      state.paused ? "Resume" : "Pause";
  };

  // EXPORT JSON

  $("export").onclick = () => {
    const blob = new Blob(
      [JSON.stringify(state.logs,null,2)],
      {type:"application/json"}
    );

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "rg-request-pro-logs.json";
    a.click();

    setTimeout(() => URL.revokeObjectURL(url),1000);
  };

  // MINIMIZE / REOPEN FIX

  $("min").onclick = () => {

    state.minimized = !state.minimized;

    const panel = root.querySelector(".panel");
    const content = $("content");

    if (state.minimized) {

      content.classList.add("hidden");

      panel.style.inset = "auto 10px 10px auto";
      panel.style.width = "210px";
      panel.style.height = "52px";

      $("min").textContent = "+";

    } else {

      content.classList.remove("hidden");

      panel.style.inset = "8px";
      panel.style.width = "auto";
      panel.style.height = "auto";

      $("min").textContent = "—";

    }
  };

  // CLOSE DASHBOARD

  $("close").onclick = () => {

    window.fetch = originalFetch;

    xp.open = originalOpen;
    xp.send = originalSend;
    xp.setRequestHeader = originalSetHeader;

    host.remove();

    delete window[KEY];
  };

  // BOOKMARKLET TOGGLE

  window[KEY] = {

    toggle: () => {

      if (!host.isConnected) {
        delete window[KEY];
        return;
      }

      if (host.style.display === "none") {

        host.style.display = "";

      } else {

        host.style.display = "none";

      }

    },

    open: () => {
      if (host.isConnected) host.style.display = "";
    },

    close: () => {
      $("close").click();
    }

  };

  render();

})();
