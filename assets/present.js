/* Classroom screen: shows a QR code that changes every 10 seconds. Shows a head count, never names. */
(function () {
  "use strict";
  var S = window.Staff, el = S.el;
  function $(id) { return document.getElementById(id); }

  var sessionId = null;
  try { sessionId = new URLSearchParams(window.location.search).get("session"); } catch (e) { sessionId = null; }

  var sess = null, key = null, offset = 0;
  var lastStep = null, lastTStep = null, backupUntil = 0, closedShown = false, wakeLock = null;
  var checkinUrl = new URL("./", window.location.href).href;

  function now() { return Date.now() + offset; }

  function drawQr(text) {
    var qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    var n = qr.getModuleCount(), quiet = 4, size = n + quiet * 2, d = "";
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.isDark(r, c)) { d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z"; }
      }
    }
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + size + " " + size);
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("aria-hidden", "true");
    var bg = document.createElementNS(NS, "rect");
    bg.setAttribute("width", size); bg.setAttribute("height", size); bg.setAttribute("fill", "#FFFFFF");
    var path = document.createElementNS(NS, "path");
    path.setAttribute("d", d); path.setAttribute("fill", "#000000");
    svg.appendChild(bg); svg.appendChild(path);
    var box = $("qr");
    while (box.firstChild) { box.removeChild(box.firstChild); }
    box.appendChild(svg);
  }

  function tick() {
    if (!sess || !key || closedShown) { return; }
    var t = now();
    var step = Math.floor(t / 10000);
    if (step !== lastStep) {
      lastStep = step;
      S.qrToken(key, sess.code, step).then(function (tok) {
        if (step === lastStep) { drawQr(checkinUrl + "?s=" + sess.code + "&t=" + tok); }
      });
    }
    $("bar").style.width = Math.max(0, 100 - ((t % 10000) / 100)) + "%";

    if (backupUntil && Date.now() > backupUntil) { hideBackup(); }
    if (backupUntil) {
      var tstep = Math.floor(t / 30000);
      if (tstep !== lastTStep) {
        lastTStep = tstep;
        S.typedCode(key, sess.code, tstep).then(function (code) {
          $("backup-digits").textContent = code.slice(0, 4) + " " + code.slice(4);
        });
      }
    }
    if (sess.late_after) {
      var late = t > new Date(sess.late_after).getTime();
      $("late-line").textContent = late
        ? "Arrivals are now marked late (cutoff was " + S.fmtTime(sess.late_after) + ")."
        : "On time until " + S.fmtTime(sess.late_after) + ".";
      $("late-line").hidden = false;
    }
  }

  function hideBackup() {
    backupUntil = 0; lastTStep = null;
    $("backup-box").hidden = true;
    $("backup-digits").textContent = "";
    $("btn-backup").textContent = "Show backup code";
    $("btn-backup").setAttribute("aria-expanded", "false");
  }

  function setCount(p) {
    $("count").textContent = p.checked_in + " of " + p.enrolled;
    $("count-label").textContent = p.checked_in + " of " + p.enrolled + " students checked in" + (p.late ? " (" + p.late + " late)" : "");
  }

  function showClosed(p) {
    if (closedShown) { return; }
    closedShown = true;
    $("qr-card").hidden = true; $("info").hidden = true; $("btn-end").hidden = true; $("loading").hidden = true;
    $("closed-detail").textContent = (p ? p.checked_in + " of " + p.enrolled + " students checked in. " : "") +
      "You can review and correct the record on the dashboard.";
    var actions = $("closed-actions");
    while (actions.firstChild) { actions.removeChild(actions.firstChild); }
    actions.appendChild(el("a", { class: "btn", href: "instructor.html#/session/" + sessionId, text: "Review this class" }));
    actions.appendChild(el("button", { class: "btn secondary", type: "button", text: "Reopen for 10 minutes", onclick: reopen }));
    $("closed").hidden = false;
    $("h-closed").focus();
    releaseWake();
  }

  function reopen() {
    S.rpc("att_session_extend", { p_session: sessionId, p_minutes: 10 }).then(function () {
      window.location.reload();
    }, function (e) { S.toast(e.message); });
  }

  function poll() {
    if (closedShown) { return; }
    S.rpc("att_session_pulse", { p_session: sessionId }).then(function (p) {
      $("conn").textContent = "";
      sess.late_after = p.late_after;
      setCount(p);
      if (!p.open) { showClosed(p); }
    }, function () {
      $("conn").textContent = "Connection lost. The code still works; the count will update when the connection returns.";
    });
  }

  function requestWake() {
    if (!("wakeLock" in navigator) || closedShown) { return; }
    navigator.wakeLock.request("screen").then(function (lock) { wakeLock = lock; }, function () {});
  }
  function releaseWake() { if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; } }

  function fail(title, message) {
    $("loading").hidden = false;
    $("h-loading").textContent = title;
    $("loading").appendChild(el("p", { text: message }));
    $("loading").appendChild(el("p", {}, [el("a", { class: "btn on-dark", href: "instructor.html", text: "Go to the dashboard" })]));
  }

  function start() {
    if (!sessionId) { fail("No class selected", "Start check-in from the dashboard."); return; }
    S.sb.auth.getSession().then(function (res) {
      if (!res.data || !res.data.session) { window.location.replace("instructor.html"); return; }
      var t0 = Date.now();
      return S.rpc("att_session_get", { p_session: sessionId }).then(function (data) {
        var t1 = Date.now();
        offset = new Date(data.server_time).getTime() - (t0 + t1) / 2;
        sess = data;
        $("course").textContent = data.course.code + ": " + data.course.title;
        $("backup-url").textContent = checkinUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
        document.title = "Check in: " + data.course.code;
        setCount(data);
        if (!data.open) { showClosed(data); return; }
        return S.importKey(data.secret).then(function (k) {
          key = k;
          sess.secret = null;
          $("loading").hidden = true;
          $("qr-card").hidden = false; $("info").hidden = false; $("btn-end").hidden = false;
          tick();
          setInterval(tick, 250);
          setInterval(poll, 4000);
          requestWake();
        });
      });
    }).catch(function (e) { fail("Could not load this class", e.message); });
  }

  $("btn-backup").addEventListener("click", function () {
    if (backupUntil) { hideBackup(); return; }
    backupUntil = Date.now() + 90000;
    $("backup-box").hidden = false;
    this.textContent = "Hide backup code";
    this.setAttribute("aria-expanded", "true");
    tick();
  });

  $("btn-full").addEventListener("click", function () {
    var d = document, root = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    } else {
      (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    }
  });

  $("btn-end").addEventListener("click", function () {
    S.confirmDialog({ title: "End check-in?", body: "Students will no longer be able to check in for this class. You can reopen it or fix the record from the dashboard.", confirm: "End check-in" })
      .then(function (yes) {
        if (!yes) { return; }
        S.rpc("att_session_end", { p_session: sessionId }).then(showClosed, function (e) { S.toast(e.message); });
      });
  });

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") { requestWake(); lastStep = null; tick(); }
  });

  start();
})();
