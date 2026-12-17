/* Student check-in page. No libraries: one small request to the attendance server. */
(function () {
  "use strict";
  var CFG = window.CHECKIN_CONFIG;
  var DEVICE_KEY = "else-checkin-device";
  var memoryKey = null;
  var state = { code: null, token: null, pass: null, lastAttempt: null };

  function $(id) { return document.getElementById(id); }

  function randomHex(bytes) {
    var a = new Uint8Array(bytes);
    (window.crypto || window.msCrypto).getRandomValues(a);
    var s = "";
    for (var i = 0; i < a.length; i++) { s += ("0" + a[i].toString(16)).slice(-2); }
    return s;
  }

  function deviceKey() {
    try {
      var k = window.localStorage.getItem(DEVICE_KEY);
      if (!k || k.length < 32) { k = randomHex(32); window.localStorage.setItem(DEVICE_KEY, k); }
      return k;
    } catch (e) {
      if (!memoryKey) { memoryKey = randomHex(32); }
      return memoryKey;
    }
  }

  function rpc(fn, args) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) { ctrl.abort(); } }, 12000);
    return fetch(CFG.url + "/rest/v1/rpc/" + fn, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": CFG.key, "Authorization": "Bearer " + CFG.key },
      body: JSON.stringify(args),
      cache: "no-store",
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) { throw new Error("http " + res.status); }
      return res.json();
    }, function (err) { clearTimeout(timer); throw err; });
  }

  function withRetry(fn, args) {
    return rpc(fn, args).catch(function () {
      return new Promise(function (resolve) { setTimeout(resolve, 1500); }).then(function () { return rpc(fn, args); });
    });
  }

  var views = ["loading", "code", "register", "done", "message"];
  function show(name, announce) {
    views.forEach(function (v) { $("view-" + v).hidden = (v !== name); });
    var h = $("h-" + name);
    if (h) { h.focus(); }
    if (announce) { $("live").textContent = announce; }
    window.scrollTo(0, 0);
  }

  function showMessage(title, body, opts) {
    opts = opts || {};
    $("h-message").textContent = title;
    $("message-body").textContent = body;
    $("btn-retry").hidden = !opts.retry;
    $("btn-usecode").hidden = !!opts.noCode;
    show("message", title + ". " + body);
  }

  function fmtTime(iso) {
    try { return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
    catch (e) { return ""; }
  }

  var STATUS_TEXT = { present: "Present", late: "Late", excused: "Excused", absent: "Absent" };

  function showDone(r) {
    var title = "You're checked in";
    var detail = "";
    if (r.status === "late") { title = "Checked in, marked late"; detail = "You arrived after the on-time cutoff for this class."; }
    if (r.status === "excused") { title = "You are marked excused"; detail = "Your instructor has already recorded you as excused for this class."; }
    if (r.already && r.status !== "excused") { detail = "You were already checked in. Nothing else to do."; }
    $("h-done").textContent = title;
    $("done-detail").textContent = detail;
    $("done-detail").hidden = !detail;
    $("done-name").textContent = r.name || "";
    $("done-course").textContent = r.course || "";
    $("done-time").textContent = r.checked_in_at ? fmtTime(r.checked_in_at) : "Recorded by your instructor";
    $("done-status").textContent = STATUS_TEXT[r.status] || r.status;
    show("done", title + ". " + (r.name || ""));
  }

  var REASONS = {
    expired_code: ["That code has expired", "The code on the screen changes every few seconds. Point your camera at the screen and scan it again."],
    wrong_code: ["That code did not match", "Check the 8 digits on the classroom screen and try again. The backup code changes every 30 seconds."],
    closed: ["Check-in has closed", "Check-in for this class is no longer open. See your instructor if you are here and need to be marked present."],
    busy: ["Please wait a moment", "Too many wrong codes were entered in the last minute. Wait one minute, or scan the code on the screen instead."],
    pass_expired: ["Please scan again", "Your check-in timed out before it was finished. Scan the code on the screen again."],
    too_many_attempts: ["See your instructor", "We could not match your email to the roster after several tries. Your instructor can check you in and fix the roster."],
    device_in_use: ["This phone is already registered", "This phone is registered to a different student in this class. See your instructor to sort it out."],
    bad_request: ["Something went wrong", "Scan the code on the screen again."]
  };

  function handle(r) {
    if (r && r.ok && r.need_registration) {
      state.pass = r.pass;
      $("reg-course").textContent = r.course || "this class";
      $("reg-error").hidden = true;
      show("register", "First time on this phone. Enter your Millsaps email.");
      return;
    }
    if (r && r.ok) { showDone(r); return; }
    var reason = (r && r.reason) || "bad_request";
    var m = REASONS[reason] || REASONS.bad_request;
    showMessage(m[0], m[1], { noCode: reason === "closed" || reason === "too_many_attempts" || reason === "device_in_use" });
  }

  function networkProblem() {
    showMessage("No connection", "We could not reach the attendance server. Check your signal or Wi-Fi, then try again.", { retry: true });
  }

  function openWith(args) {
    state.lastAttempt = args;
    show("loading", "Checking you in");
    withRetry("att_checkin_open", args).then(handle, networkProblem);
  }

  function start() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { params = null; }
    var s = params && params.get("s");
    var t = params && params.get("t");
    if (params && (s || t) && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    if (s && t) {
      state.code = s; state.token = t;
      openWith({ p_code: s, p_token: t, p_typed: null, p_device: deviceKey() });
    } else {
      show("code");
    }
  }

  $("typed").addEventListener("input", function () {
    var d = this.value.replace(/\D/g, "").slice(0, 8);
    this.value = d.length > 4 ? d.slice(0, 4) + " " + d.slice(4) : d;
  });

  $("form-code").addEventListener("submit", function (e) {
    e.preventDefault();
    var d = $("typed").value.replace(/\D/g, "");
    if (d.length !== 8) {
      $("code-error").textContent = "Enter all 8 digits of the backup code.";
      $("code-error").hidden = false;
      $("typed").setAttribute("aria-invalid", "true");
      $("typed").focus();
      return;
    }
    $("code-error").hidden = true;
    $("typed").removeAttribute("aria-invalid");
    openWith({ p_code: null, p_token: null, p_typed: d, p_device: deviceKey() });
  });

  $("form-register").addEventListener("submit", function (e) {
    e.preventDefault();
    var email = $("email").value.trim();
    var err = $("reg-error");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      err.textContent = "Enter your full Millsaps email address, for example name@millsaps.edu.";
      err.hidden = false;
      $("email").setAttribute("aria-invalid", "true");
      $("email").focus();
      return;
    }
    err.hidden = true;
    $("email").removeAttribute("aria-invalid");
    var btn = $("btn-register");
    btn.disabled = true; btn.textContent = "Checking in...";
    withRetry("att_checkin_register", { p_pass: state.pass, p_email: email, p_device: deviceKey() }).then(function (r) {
      btn.disabled = false; btn.textContent = "Check in";
      if (r && !r.ok && r.reason === "not_on_roster") {
        var left = typeof r.attempts_left === "number" ? r.attempts_left : null;
        err.textContent = "We could not find that email on the roster for this class. Check for typos and use your Millsaps address." +
          (left !== null ? " Tries left: " + left + "." : "");
        err.hidden = false;
        $("email").setAttribute("aria-invalid", "true");
        $("email").focus();
        return;
      }
      handle(r);
    }, function () {
      btn.disabled = false; btn.textContent = "Check in";
      err.textContent = "We could not reach the attendance server. Check your signal or Wi-Fi and press Check in again.";
      err.hidden = false;
    });
  });

  $("btn-retry").addEventListener("click", function () {
    if (state.lastAttempt) { openWith(state.lastAttempt); } else { show("code"); }
  });
  $("btn-usecode").addEventListener("click", function () {
    $("code-error").hidden = true;
    $("typed").value = "";
    show("code");
    $("typed").focus();
  });

  start();
})();
