/* Shared helpers for the instructor pages (dashboard and classroom screen). */
window.Staff = (function () {
  "use strict";
  var CFG = window.CHECKIN_CONFIG;

  // Keep the sign-in for this browser tab only, so a shared classroom computer does not stay signed in.
  var store;
  try { store = window.sessionStorage; store.setItem("_probe", "1"); store.removeItem("_probe"); } catch (e) { store = undefined; }

  var sb = window.supabase.createClient(CFG.url, CFG.key, {
    auth: { storage: store, persistSession: !!store, autoRefreshToken: true, detectSessionInUrl: false }
  });

  function friendly(error) {
    var msg = (error && error.message) || "";
    if (error && (error.code === "42501" || error.code === "PGRST301" || error.status === 401)) {
      return "You are not signed in as an instructor for this course.";
    }
    if (/failed to fetch|networkerror|load failed|network request/i.test(msg)) {
      return "Could not reach the attendance server. Check the internet connection and try again.";
    }
    return msg || "Something went wrong. Please try again.";
  }

  function rpc(fn, args) {
    return sb.rpc(fn, args || {}).then(function (res) {
      if (res.error) {
        var e = new Error(friendly(res.error));
        e.code = res.error.code;
        throw e;
      }
      return res.data;
    }, function (err) {
      throw new Error(friendly(err));
    });
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) { return; }
        if (k === "class") { node.className = v; }
        else if (k === "text") { node.textContent = v; }
        else if (k.slice(0, 2) === "on" && typeof v === "function") { node.addEventListener(k.slice(2), v); }
        else if (v === true) { node.setAttribute(k, ""); }
        else { node.setAttribute(k, v); }
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) { return; }
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function fmtTime(iso) {
    if (!iso) { return ""; }
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  function fmtDate(iso) {
    if (!iso) { return ""; }
    return new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  }
  function fmtDateTime(iso) { return fmtDate(iso) + ", " + fmtTime(iso); }

  var toastTimer = null;
  function toast(message) {
    var t = document.getElementById("toast");
    if (!t) {
      t = el("div", { id: "toast", class: "toast", role: "status", "aria-live": "polite" });
      document.body.appendChild(t);
    }
    t.textContent = message;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 4000);
  }

  // Accessible confirmation box. Resolves with true/false, or with the typed text when opts.input is set.
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var input = null;
      var body = [el("h2", { id: "dlg-title", text: opts.title }), el("p", { id: "dlg-body", text: opts.body })];
      if (opts.input) {
        input = el("input", { type: "text", id: "dlg-input", autocomplete: "off" });
        body.push(el("div", { class: "field" }, [el("label", { for: "dlg-input", text: opts.input }), input]));
      }
      var ok = el("button", { class: "btn", type: "submit", text: opts.confirm || "Confirm" });
      var cancel = el("button", { class: "btn secondary", type: "button", text: "Cancel" });
      var form = el("form", { method: "dialog" }, body.concat([el("div", { class: "btn-row" }, [ok, cancel])]));
      var dlg = el("dialog", { "aria-labelledby": "dlg-title", "aria-describedby": "dlg-body" }, [form]);
      var done = false;
      function finish(value) {
        if (done) { return; }
        done = true;
        if (dlg.open) { dlg.close(); }
        dlg.remove();
        resolve(value);
      }
      form.addEventListener("submit", function (e) { e.preventDefault(); finish(input ? input.value : true); });
      cancel.addEventListener("click", function () { finish(false); });
      dlg.addEventListener("cancel", function (e) { e.preventDefault(); finish(false); });
      document.body.appendChild(dlg);
      if (typeof dlg.showModal === "function") { dlg.showModal(); } else { dlg.setAttribute("open", ""); }
      (input || cancel).focus();
    });
  }

  function hexToBytes(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) { out[i] = parseInt(hex.substr(i * 2, 2), 16); }
    return out;
  }
  function bytesToHex(buf) {
    var a = new Uint8Array(buf), s = "";
    for (var i = 0; i < a.length; i++) { s += ("0" + a[i].toString(16)).slice(-2); }
    return s;
  }
  // Must match attendance.token_hex / attendance.typed_code on the server.
  function hmacHex(key, message) {
    return window.crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)).then(bytesToHex);
  }
  function importKey(secretHex) {
    return window.crypto.subtle.importKey("raw", hexToBytes(secretHex), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  }
  function qrToken(key, code, step) {
    return hmacHex(key, code + ":" + step).then(function (h) { return h.slice(0, 12); });
  }
  function typedCode(key, code, step) {
    return hmacHex(key, code + ":T:" + step).then(function (h) {
      var n = parseInt(h.slice(0, 12), 16) % 100000000;
      return ("00000000" + n).slice(-8);
    });
  }

  return {
    sb: sb, rpc: rpc, el: el, fmtTime: fmtTime, fmtDate: fmtDate, fmtDateTime: fmtDateTime,
    toast: toast, confirmDialog: confirmDialog, importKey: importKey, qrToken: qrToken, typedCode: typedCode
  };
})();
