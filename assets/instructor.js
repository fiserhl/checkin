/* Instructor dashboard: courses, starting check-in, roster, corrections, reports and exports. */
(function () {
  "use strict";
  var S = window.Staff, el = S.el, rpc = S.rpc;
  var app = document.getElementById("app");
  var me = null, courses = [], refreshTimer = null;

  var STATUS = { present: "Present", late: "Late", excused: "Excused", absent: "Absent" };

  function clearTimer() { if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; } }

  function render(nodes, title) {
    clearTimer();
    while (app.firstChild) { app.removeChild(app.firstChild); }
    nodes.forEach(function (n) { if (n) { app.appendChild(n); } });
    document.title = (title ? title + " | " : "") + "Attendance | Else School of Management";
    var h = app.querySelector("h1");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus(); }
    window.scrollTo(0, 0);
  }

  function errorNotice(message) { return el("div", { class: "notice error", role: "alert" }, [el("p", { text: message })]); }
  function showError(e) { S.toast(e && e.message ? e.message : "Something went wrong."); }
  function loading(text) { render([el("p", { class: "muted", text: text || "Loading." })]); }

  function field(labelText, input, hint) {
    var id = input.id;
    var label = el("label", { for: id }, [labelText]);
    if (hint) { label.appendChild(el("span", { class: "hint", text: hint })); }
    return el("div", { class: "field" }, [label, input]);
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hhmm(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); }

  /* ---------- sign in ---------- */
  function viewSignIn(message) {
    document.getElementById("who").hidden = true;
    document.getElementById("btn-signout").hidden = true;
    var email = el("input", { id: "si-email", type: "email", autocomplete: "username", required: true, autocapitalize: "none", spellcheck: "false" });
    var pass = el("input", { id: "si-pass", type: "password", autocomplete: "current-password", required: true });
    var err = el("div", { class: "notice error", role: "alert", hidden: true });
    var btn = el("button", { class: "btn", type: "submit", text: "Sign in" });
    var form = el("form", { novalidate: true, onsubmit: function (e) {
      e.preventDefault();
      err.hidden = true;
      if (!email.value.trim() || !pass.value) { err.textContent = "Enter your email and password."; err.hidden = false; email.focus(); return; }
      btn.disabled = true; btn.textContent = "Signing in...";
      S.sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }).then(function (res) {
        btn.disabled = false; btn.textContent = "Sign in";
        if (res.error) {
          err.textContent = /invalid/i.test(res.error.message || "") ? "That email and password did not match. Try again." : (res.error.message || "Sign-in failed.");
          err.hidden = false; pass.value = ""; pass.focus();
          return;
        }
        boot();
      }, function () {
        btn.disabled = false; btn.textContent = "Sign in";
        err.textContent = "Could not reach the attendance server. Check the internet connection and try again."; err.hidden = false;
      });
    } }, [field("Email", email), field("Password", pass), btn]);
    render([el("div", { class: "card", style: null }, [
      el("h1", { text: "Instructor sign-in" }),
      el("p", { text: "Sign in with your Else School operations account to take attendance." }),
      message ? errorNotice(message) : null, err, form
    ])], "Sign in");
    app.firstChild.style.maxWidth = "30rem";
  }

  function signOut() {
    S.sb.auth.signOut().then(function () { me = null; courses = []; window.location.hash = ""; viewSignIn(); });
  }
  document.getElementById("btn-signout").addEventListener("click", signOut);

  function boot() {
    loading("Loading the attendance dashboard.");
    S.sb.auth.getSession().then(function (res) {
      if (!res.data || !res.data.session) { viewSignIn(); return; }
      return rpc("att_me", {}).then(function (info) {
        if (!info || !info.instructor) {
          S.sb.auth.signOut();
          viewSignIn("That account is not set up as an instructor for attendance.");
          return;
        }
        me = info;
        var who = document.getElementById("who");
        who.textContent = info.name; who.hidden = false;
        document.getElementById("btn-signout").hidden = false;
        route();
      });
    }).catch(function (e) { render([el("h1", { text: "Attendance" }), errorNotice(e.message),
      el("button", { class: "btn", type: "button", text: "Try again", onclick: boot })]); });
  }

  /* ---------- routing ---------- */
  function route() {
    if (!me) { return; }
    var parts = window.location.hash.replace(/^#\/?/, "").split("/");
    if (parts[0] === "course" && parts[1]) { viewCourse(parts[1], parts[2] || "classes"); }
    else if (parts[0] === "session" && parts[1]) { viewSession(parts[1]); }
    else { viewHome(); }
  }
  window.addEventListener("hashchange", route);

  function loadCourses() { return rpc("att_courses", {}).then(function (list) { courses = list || []; return courses; }); }
  function findCourse(id) { for (var i = 0; i < courses.length; i++) { if (courses[i].id === id) { return courses[i]; } } return null; }

  /* ---------- course form (add and settings) ---------- */
  function courseForm(c, onSaved) {
    var p = c ? "cs-" : "ca-";
    var code = el("input", { id: p + "code", type: "text", maxlength: "40", required: true, value: c ? c.code : "" });
    var title = el("input", { id: p + "title", type: "text", maxlength: "160", required: true, value: c ? c.title : "" });
    var term = el("input", { id: p + "term", type: "text", maxlength: "60", value: c ? c.term : "" });
    var start = el("input", { id: p + "start", type: "time", value: c && c.start_time ? c.start_time : "" });
    var late = el("input", { id: p + "late", type: "number", min: "0", max: "180", inputmode: "numeric", value: c ? (c.late_after_min === null ? "" : String(c.late_after_min)) : "5" });
    var mins = el("input", { id: p + "mins", type: "number", min: "10", max: "360", inputmode: "numeric", value: c ? String(c.session_minutes) : "90" });
    var err = el("div", { class: "notice error", role: "alert", hidden: true });
    var btn = el("button", { class: "btn", type: "submit", text: c ? "Save settings" : "Add course" });
    return el("form", { novalidate: true, onsubmit: function (e) {
      e.preventDefault(); err.hidden = true;
      if (!code.value.trim() || !title.value.trim()) { err.textContent = "Enter a course code and a title."; err.hidden = false; code.focus(); return; }
      btn.disabled = true;
      rpc("att_course_save", {
        p_id: c ? c.id : null, p_code: code.value, p_title: title.value, p_term: term.value,
        p_start_time: start.value || null, p_late_min: late.value === "" ? null : parseInt(late.value, 10),
        p_minutes: mins.value === "" ? 90 : parseInt(mins.value, 10)
      }).then(function (r) { btn.disabled = false; onSaved(r.id); }, function (e2) { btn.disabled = false; err.textContent = e2.message; err.hidden = false; });
    } }, [
      err,
      el("div", { class: "row" }, [field("Course code", code, "For example ADMN 3000"), field("Title", title), field("Term", term, "For example Spring 2027")]),
      el("div", { class: "row" }, [
        field("Usual start time", start, "Optional. Used to pre-fill the start time."),
        field("Mark late after (minutes)", late, "Leave blank to never mark anyone late."),
        field("Keep check-in open (minutes)", mins, "Check-in closes by itself after this long.")
      ]),
      btn
    ]);
  }

  /* ---------- home ---------- */
  function viewHome() {
    loading("Loading your courses.");
    loadCourses().then(function (list) {
      var active = list.filter(function (c) { return !c.archived; });
      var archived = list.filter(function (c) { return c.archived; });
      function card(c) {
        return el("div", { class: "course-card" }, [
          el("h3", { text: c.code }),
          el("p", { text: c.title }),
          el("p", { class: "meta", text: (c.term ? c.term + " · " : "") + c.students + " students · " + c.sessions + " classes recorded" }),
          el("div", { class: "btn-row" }, [
            c.open_session ? el("a", { class: "btn", href: "present.html?session=" + c.open_session, text: "Open check-in screen" }) : null,
            el("a", { class: "btn" + (c.open_session ? " secondary" : ""), href: "#/course/" + c.id + "/classes", text: c.open_session ? "Manage" : "Open course" })
          ])
        ]);
      }
      var nodes = [el("h1", { text: "Your courses" })];
      if (!list.length) {
        nodes.push(el("div", { class: "card tint" }, [el("p", { text: "You have no courses yet. Add your first course below, then add its roster." })]));
      } else {
        nodes.push(el("div", { class: "course-grid" }, active.map(card)));
      }
      nodes.push(el("div", { class: "card" }, [el("h2", { text: "Add a course" }), courseForm(null, function (id) {
        S.toast("Course added. Next, add the roster.");
        loadCourses().then(function () { window.location.hash = "#/course/" + id + "/roster"; });
      })]));
      if (archived.length) {
        nodes.push(el("h2", { text: "Archived courses" }));
        nodes.push(el("div", { class: "course-grid" }, archived.map(card)));
      }
      render(nodes, "Your courses");
    }).catch(function (e) { render([el("h1", { text: "Your courses" }), errorNotice(e.message)]); });
  }

  /* ---------- course shell ---------- */
  function courseHeader(c, tab) {
    var tabs = [["classes", "Classes"], ["roster", "Roster"], ["report", "Report"], ["settings", "Settings"]];
    return [
      el("p", { class: "crumbs" }, [el("a", { href: "#/", text: "All courses" })]),
      el("h1", { text: c.code + ": " + c.title }),
      el("p", { class: "muted", text: (c.term || "") + (c.archived ? " (archived)" : "") }),
      el("nav", { "aria-label": "Course sections" }, [el("ul", { class: "tabs" }, tabs.map(function (t) {
        return el("li", {}, [el("a", { href: "#/course/" + c.id + "/" + t[0], "aria-current": tab === t[0] ? "page" : null, text: t[1] })]);
      }))])
    ];
  }

  function viewCourse(id, tab) {
    loading("Loading the course.");
    loadCourses().then(function () {
      var c = findCourse(id);
      if (!c) { render([el("h1", { text: "Course not found" }), el("p", {}, [el("a", { href: "#/", text: "Back to all courses" })])]); return; }
      if (tab === "roster") { return tabRoster(c); }
      if (tab === "report") { return tabReport(c); }
      if (tab === "settings") { return tabSettings(c); }
      return tabClasses(c);
    }).catch(function (e) { render([el("h1", { text: "Course" }), errorNotice(e.message)]); });
  }

  /* ---------- classes tab ---------- */
  function tabClasses(c) {
    return rpc("att_sessions", { p_course: c.id }).then(function (list) {
      var nodes = courseHeader(c, "classes");
      var panel;
      if (c.open_session) {
        panel = el("div", { class: "card tint" }, [
          el("h2", { text: "Check-in is open now" }),
          el("div", { class: "btn-row" }, [
            el("a", { class: "btn", href: "present.html?session=" + c.open_session, text: "Open check-in screen" }),
            el("a", { class: "btn secondary", href: "#/session/" + c.open_session, text: "See who is here" }),
            el("button", { class: "btn secondary", type: "button", text: "End check-in", onclick: function () {
              rpc("att_session_end", { p_session: c.open_session }).then(function () { S.toast("Check-in ended."); route(); }, showError);
            } })
          ])
        ]);
      } else {
        var now = new Date(), def = hhmm(now);
        if (c.start_time) {
          var sp = c.start_time.split(":"), sched = new Date(now); sched.setHours(+sp[0], +sp[1], 0, 0);
          var diff = (now - sched) / 60000;
          if (diff > -45 && diff < c.session_minutes) { def = c.start_time; }
        }
        var start = el("input", { id: "st-start", type: "time", required: true, value: def });
        var late = el("input", { id: "st-late", type: "number", min: "0", max: "180", inputmode: "numeric", value: c.late_after_min === null ? "" : String(c.late_after_min) });
        var mins = el("input", { id: "st-mins", type: "number", min: "10", max: "360", inputmode: "numeric", value: String(c.session_minutes) });
        var cutoff = el("p", { class: "small muted", "aria-live": "polite" });
        var btn = el("button", { class: "btn", type: "submit", text: "Start check-in" });
        var updateCutoff = function () {
          if (!start.value) { cutoff.textContent = ""; return; }
          var p = start.value.split(":"), d = new Date(); d.setHours(+p[0], +p[1], 0, 0);
          if (late.value === "") { cutoff.textContent = "No one will be marked late."; return; }
          var lc = new Date(d.getTime() + parseInt(late.value, 10) * 60000);
          cutoff.textContent = "Students who check in after " + S.fmtTime(lc.toISOString()) + " are marked late." +
            (lc < new Date() ? " That time has already passed, so everyone checking in now would be late. Adjust the start time if that is not what you want." : "");
        };
        start.addEventListener("input", updateCutoff); late.addEventListener("input", updateCutoff);
        panel = el("div", { class: "card tint" }, [
          el("h2", { text: "Start today's class" }),
          c.students === 0 ? el("p", {}, ["This course has no students yet. ", el("a", { href: "#/course/" + c.id + "/roster", text: "Add the roster first." })]) : null,
          el("form", { novalidate: true, onsubmit: function (e) {
            e.preventDefault();
            if (!start.value) { start.focus(); return; }
            var p = start.value.split(":"), d = new Date(); d.setHours(+p[0], +p[1], 0, 0);
            btn.disabled = true;
            rpc("att_session_start", { p_course: c.id, p_starts_at: d.toISOString(),
              p_late_min: late.value === "" ? null : parseInt(late.value, 10),
              p_minutes: mins.value === "" ? c.session_minutes : parseInt(mins.value, 10) })
              .then(function (s) { window.location.href = "present.html?session=" + s.id; },
                    function (e2) { btn.disabled = false; showError(e2); });
          } }, [
            el("div", { class: "row" }, [
              field("Class start time", start),
              field("Mark late after (minutes)", late, "Blank means no late marking."),
              field("Keep check-in open (minutes)", mins)
            ]),
            cutoff, btn
          ])
        ]);
        updateCutoff();
      }
      nodes.push(panel);

      if (!list.length) {
        nodes.push(el("p", { class: "muted", text: "No classes recorded yet. Each time you start check-in, that class appears here." }));
      } else {
        var rows = list.map(function (s) {
          return el("tr", {}, [
            el("th", { scope: "row" }, [S.fmtDateTime(s.starts_at), s.open ? el("span", { class: "flag", text: "Open now" }) : null]),
            el("td", { class: "num", text: String(s.present) }), el("td", { class: "num", text: String(s.late) }),
            el("td", { class: "num", text: String(s.excused) }), el("td", { class: "num", text: String(s.absent) }),
            el("td", { text: s.new_devices ? s.new_devices + " new phone" + (s.new_devices === 1 ? "" : "s") : "" }),
            el("td", {}, [el("a", { href: "#/session/" + s.id, "aria-label": "Review class on " + S.fmtDateTime(s.starts_at), text: "Review" })])
          ]);
        });
        nodes.push(el("div", { class: "table-wrap" }, [el("table", {}, [
          el("caption", { text: "Recorded classes" }),
          el("thead", {}, [el("tr", {}, ["Class", "Present", "Late", "Excused", "Absent", "To check", "Record"].map(function (h, i) {
            return el("th", { scope: "col", class: i > 0 && i < 5 ? "num" : null, text: h });
          }))]),
          el("tbody", {}, rows)
        ])]));
      }
      render(nodes, c.code);
    });
  }

  /* ---------- one class (session) ---------- */
  function viewSession(id) {
    loading("Loading the class record.");
    var refs = {}, statsBox = el("ul", { class: "stats", "aria-label": "Totals for this class" });

    function detailText(r) {
      var bits = [];
      if (r.status === "not_enrolled" && !r.recorded) { bits.push("Not on the roster yet for this class"); }
      else if (!r.recorded) { bits.push("No check-in"); }
      else if (r.source === "self") { bits.push("Checked in " + S.fmtTime(r.checked_in_at)); }
      else { bits.push(r.checked_in_at ? "Checked in " + S.fmtTime(r.checked_in_at) + ", changed by instructor" : "Marked by instructor"); }
      return bits.join(". ");
    }
    function fillStats(rows) {
      var n = { present: 0, late: 0, excused: 0, absent: 0 };
      rows.forEach(function (r) { if (n[r.status] !== undefined) { n[r.status]++; } });
      while (statsBox.firstChild) { statsBox.removeChild(statsBox.firstChild); }
      ["present", "late", "excused", "absent"].forEach(function (k) {
        statsBox.appendChild(el("li", {}, [el("strong", { text: String(n[k]) }), STATUS[k]]));
      });
    }
    function apply(data) {
      fillStats(data.rows);
      data.rows.forEach(function (r) {
        var ref = refs[r.student_id];
        if (!ref) { return; }
        if (document.activeElement !== ref.select) { ref.select.value = STATUS[r.status] ? r.status : "absent"; }
        if (document.activeElement !== ref.note) { ref.note.value = r.note || ""; ref.note.dataset.saved = r.note || ""; }
        while (ref.detail.firstChild) { ref.detail.removeChild(ref.detail.firstChild); }
        ref.detail.appendChild(document.createTextNode(detailText(r)));
        if (r.new_device) { ref.detail.appendChild(el("span", { class: "flag", text: "New phone" })); }
      });
    }
    function reload() { return rpc("att_session_detail", { p_session: id }).then(function (d) { apply(d); return d; }); }
    function mark(r, ref, message) {
      rpc("att_mark", { p_session: id, p_student: r.student_id, p_status: ref.select.value, p_note: ref.note.value })
        .then(function () { S.toast(message); return reload(); }).catch(showError);
    }

    rpc("att_session_detail", { p_session: id }).then(function (data) {
      var s = data.session, c = s.course;
      var body = data.rows.map(function (r) {
        var sid = "st-" + r.student_id, nid = "nt-" + r.student_id;
        var select = el("select", { id: sid, "aria-label": "Status for " + r.name },
          ["present", "late", "excused", "absent"].map(function (k) { return el("option", { value: k, text: STATUS[k] }); }));
        var note = el("input", { id: nid, type: "text", maxlength: "300", "aria-label": "Note for " + r.name });
        var detail = el("td", {});
        var ref = refs[r.student_id] = { select: select, note: note, detail: detail };
        select.addEventListener("change", function () { mark(r, ref, r.name + " marked " + STATUS[select.value].toLowerCase() + "."); });
        note.addEventListener("change", function () { if (note.value !== (note.dataset.saved || "")) { mark(r, ref, "Note saved for " + r.name + "."); } });
        return el("tr", { class: r.active ? null : "dropped" }, [
          el("th", { scope: "row" }, [r.name, r.active ? null : el("span", { class: "small", text: " (dropped)" })]),
          el("td", {}, [select]), detail, el("td", {}, [note])
        ]);
      });
      var actions = el("div", { class: "btn-row" }, [
        s.open ? el("a", { class: "btn", href: "present.html?session=" + id, text: "Open check-in screen" }) : null,
        s.open ? el("button", { class: "btn secondary", type: "button", text: "End check-in", onclick: function () {
          rpc("att_session_end", { p_session: id }).then(function () { S.toast("Check-in ended."); viewSession(id); }, showError);
        } }) : el("button", { class: "btn secondary", type: "button", text: "Reopen for 10 minutes", onclick: function () {
          rpc("att_session_extend", { p_session: id, p_minutes: 10 }).then(function () { S.toast("Check-in reopened for 10 minutes."); viewSession(id); }, showError);
        } }),
        el("button", { class: "btn quiet", type: "button", text: "Delete this class", onclick: function () {
          S.confirmDialog({ title: "Delete this class?", body: "This removes the class on " + S.fmtDateTime(s.starts_at) + " and every check-in recorded for it. This cannot be undone.", confirm: "Delete class" })
            .then(function (yes) { if (!yes) { return; }
              rpc("att_session_delete", { p_session: id }).then(function () { S.toast("Class deleted."); window.location.hash = "#/course/" + c.id + "/classes"; }, showError); });
        } })
      ]);
      render([
        el("p", { class: "crumbs" }, [el("a", { href: "#/", text: "All courses" }), " / ", el("a", { href: "#/course/" + c.id + "/classes", text: c.code })]),
        el("h1", { text: S.fmtDateTime(s.starts_at) }),
        el("p", {}, [el("span", { class: "status " + (s.open ? "open" : "absent"), text: s.open ? "Check-in open" : "Check-in closed" }),
          " ", el("span", { class: "muted", text: c.code + ": " + c.title + (s.late_after ? ". Late after " + S.fmtTime(s.late_after) + "." : ". No late marking.") })]),
        statsBox, actions,
        el("p", { class: "small muted", text: "Change a status or add a note and it saves right away. Every change is logged." }),
        el("div", { class: "table-wrap" }, [el("table", {}, [
          el("caption", { text: "Students" }),
          el("thead", {}, [el("tr", {}, ["Student", "Status", "Check-in", "Note"].map(function (h) { return el("th", { scope: "col", text: h }); }))]),
          el("tbody", {}, body)
        ])])
      ], S.fmtDate(s.starts_at));
      apply(data);
      if (s.open) { refreshTimer = setInterval(function () { reload().catch(function () {}); }, 15000); }
    }).catch(function (e) { render([el("h1", { text: "Class record" }), errorNotice(e.message), el("p", {}, [el("a", { href: "#/", text: "Back to all courses" })])]); });
  }

  /* ---------- roster tab ---------- */
  function tabRoster(c) {
    return rpc("att_roster", { p_course: c.id }).then(function (list) {
      var nodes = courseHeader(c, "roster");
      var editBox = el("div", {});
      function again(msg) { if (msg) { S.toast(msg); } viewCourse(c.id, "roster"); }

      function editForm(st) {
        var name = el("input", { id: "ed-name", type: "text", maxlength: "120", required: true, value: st ? st.name : "" });
        var email = el("input", { id: "ed-email", type: "email", maxlength: "200", required: true, autocapitalize: "none", spellcheck: "false", value: st ? st.email : "" });
        var err = el("div", { class: "notice error", role: "alert", hidden: true });
        return el("form", { novalidate: true, onsubmit: function (e) {
          e.preventDefault(); err.hidden = true;
          rpc("att_student_save", { p_course: c.id, p_student: st ? st.id : null, p_name: name.value, p_email: email.value, p_active: st ? st.active : true })
            .then(function () { again(st ? "Student updated." : "Student added."); }, function (e2) { err.textContent = e2.message; err.hidden = false; });
        } }, [err, el("div", { class: "row" }, [field("Full name", name), field("Millsaps email", email)]),
          el("div", { class: "btn-row" }, [el("button", { class: "btn", type: "submit", text: st ? "Save changes" : "Add student" }),
            st ? el("button", { class: "btn secondary", type: "button", text: "Cancel", onclick: function () { while (editBox.firstChild) { editBox.removeChild(editBox.firstChild); } } }) : null])]);
      }

      if (list.length) {
        var rows = list.map(function (st) {
          return el("tr", { class: st.active ? null : "dropped" }, [
            el("th", { scope: "row", text: st.name }), el("td", { text: st.email }),
            el("td", { text: st.active ? "Active" : "Dropped" }), el("td", { class: "num", text: String(st.devices) }),
            el("td", {}, [el("div", { class: "btn-row" }, [
              el("button", { class: "btn quiet", type: "button", text: "Edit", "aria-label": "Edit " + st.name, onclick: function () {
                while (editBox.firstChild) { editBox.removeChild(editBox.firstChild); }
                var h = el("h2", { text: "Edit " + st.name, tabindex: "-1" });
                editBox.appendChild(el("div", { class: "card" }, [h, editForm(st)])); h.focus();
              } }),
              st.devices ? el("button", { class: "btn quiet", type: "button", text: "Reset phones", "aria-label": "Reset phones for " + st.name, onclick: function () {
                rpc("att_student_reset_devices", { p_student: st.id }).then(function () { again(st.name + " will register a phone again at the next check-in."); }, showError);
              } }) : null,
              el("button", { class: "btn quiet", type: "button", text: st.active ? "Mark dropped" : "Restore", "aria-label": (st.active ? "Mark dropped: " : "Restore: ") + st.name, onclick: function () {
                rpc("att_student_save", { p_course: c.id, p_student: st.id, p_name: st.name, p_email: st.email, p_active: !st.active })
                  .then(function () { again(st.name + (st.active ? " marked dropped." : " restored.")); }, showError);
              } }),
              el("button", { class: "btn quiet", type: "button", text: "Delete", "aria-label": "Delete " + st.name, onclick: function () {
                S.confirmDialog({ title: "Delete " + st.name + "?", body: "This removes the student and all of their attendance for this course. To keep their record, use Mark dropped instead.", confirm: "Delete student" })
                  .then(function (yes) { if (yes) { rpc("att_student_delete", { p_student: st.id }).then(function () { again("Student deleted."); }, showError); } });
              } })
            ])])
          ]);
        });
        nodes.push(el("div", { class: "table-wrap" }, [el("table", {}, [
          el("caption", { text: "Roster (" + list.filter(function (x) { return x.active; }).length + " active)" }),
          el("thead", {}, [el("tr", {}, ["Student", "Email", "Enrollment", "Phones", "Actions"].map(function (h, i) { return el("th", { scope: "col", class: i === 3 ? "num" : null, text: h }); }))]),
          el("tbody", {}, rows)
        ])]));
        nodes.push(el("p", { class: "small muted", text: "Phones shows how many phones a student has registered. More than one can be normal (a new phone or a cleared browser); several is worth a conversation." }));
      } else {
        nodes.push(el("div", { class: "card tint" }, [el("p", { text: "No students yet. Paste or upload your roster below." })]));
      }
      nodes.push(editBox);

      /* import */
      var text = el("textarea", { id: "im-text", spellcheck: "false", placeholder: "Jane Doe, jdoe@millsaps.edu" });
      var file = el("input", { id: "im-file", type: "file", accept: ".csv,.txt,.tsv,text/csv,text/plain" });
      var lastFirst = el("input", { id: "im-lf", type: "checkbox" });
      var drop = el("input", { id: "im-drop", type: "checkbox" });
      var preview = el("div", { "aria-live": "polite" });
      file.addEventListener("change", function () {
        var f = file.files && file.files[0]; if (!f) { return; }
        var reader = new FileReader();
        reader.onload = function () { text.value = String(reader.result || ""); doPreview(); };
        reader.readAsText(f);
      });
      function doPreview() {
        var parsed = window.parseRoster(text.value, lastFirst.checked);
        while (preview.firstChild) { preview.removeChild(preview.firstChild); }
        if (!parsed.rows.length) { preview.appendChild(errorNotice("No students found. Each line needs a name and an email address.")); return; }
        var shown = parsed.rows.slice(0, 8).map(function (r) { return el("tr", {}, [el("th", { scope: "row", text: r.name }), el("td", { text: r.email })]); });
        var go = el("button", { class: "btn", type: "button", text: "Import " + parsed.rows.length + " student" + (parsed.rows.length === 1 ? "" : "s"), onclick: function () {
          go.disabled = true;
          rpc("att_roster_import", { p_course: c.id, p_rows: parsed.rows, p_deactivate_missing: drop.checked }).then(function (r) {
            again("Roster updated: " + r.added + " added, " + r.updated + " already there" + (r.deactivated ? ", " + r.deactivated + " marked dropped" : "") + ".");
          }, function (e) { go.disabled = false; showError(e); });
        } });
        preview.appendChild(el("div", { class: "table-wrap" }, [el("table", {}, [
          el("caption", { text: "Preview: " + parsed.rows.length + " students found" + (parsed.skipped ? ", " + parsed.skipped + " lines skipped" : "") }),
          el("thead", {}, [el("tr", {}, [el("th", { scope: "col", text: "Name" }), el("th", { scope: "col", text: "Email" })])]),
          el("tbody", {}, shown)
        ])]));
        if (parsed.rows.length > 8) { preview.appendChild(el("p", { class: "small muted", text: "Showing the first 8." })); }
        preview.appendChild(el("p", { class: "small", text: "Check that names read first name then last name. If they are reversed, tick the box above and preview again." }));
        preview.appendChild(go);
      }
      nodes.push(el("div", { class: "card" }, [
        el("h2", { text: "Add or update the roster" }),
        el("p", { text: "Paste from a spreadsheet or upload the participants file from Course Connect. Each student needs a name and their Millsaps email. Students already on the roster are kept, with their attendance." }),
        field("Paste students here", text, "One student per line. Columns can be separated by tabs or commas."),
        field("Or choose a file", file, "CSV or text file."),
        el("div", { class: "field" }, [el("label", { class: "check", for: "im-lf" }, [lastFirst, "Names are listed last name first"])]),
        el("div", { class: "field" }, [el("label", { class: "check", for: "im-drop" }, [drop, "Mark students who are not in this list as dropped"])]),
        el("button", { class: "btn secondary", type: "button", text: "Preview", onclick: doPreview }),
        preview
      ]));
      nodes.push(el("div", { class: "card" }, [el("h2", { text: "Add one student" }), editForm(null)]));
      render(nodes, c.code + " roster");
    });
  }

  /* ---------- report tab ---------- */
  function csvCell(v) {
    var s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) { s = "'" + s; }
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function download(name, rows) {
    var csv = "\uFEFF" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n";
    var url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    var a = el("a", { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function stamp(iso) { var d = new Date(iso); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + hhmm(d); }

  function tabReport(c) {
    return rpc("att_report", { p_course: c.id }).then(function (rep) {
      var nodes = courseHeader(c, "report");
      var closed = rep.sessions.filter(function (s) { return !s.open; });
      var totals = rep.students.map(function (st) {
        var n = { present: 0, late: 0, excused: 0, absent: 0 };
        closed.forEach(function (s) { var m = st.marks[s.id]; if (n[m] !== undefined) { n[m]++; } });
        var counted = n.present + n.late + n.absent;
        return { st: st, n: n, counted: counted, rate: counted ? Math.round(((n.present + n.late) / counted) * 100) : null };
      });
      if (!rep.sessions.length) {
        nodes.push(el("p", { class: "muted", text: "Nothing to report yet. The report fills in after your first class." }));
        render(nodes, c.code + " report"); return;
      }
      var slug = (c.code + "-" + (c.term || "")).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
      nodes.push(el("div", { class: "btn-row no-print" }, [
        el("button", { class: "btn", type: "button", text: "Download summary (CSV)", onclick: function () {
          download(slug + "-attendance-summary.csv", [["Student", "Email", "Enrollment", "Present", "Late", "Excused", "Absent", "Classes counted", "Attendance rate"]].concat(
            totals.map(function (t) { return [t.st.name, t.st.email, t.st.active ? "Active" : "Dropped", t.n.present, t.n.late, t.n.excused, t.n.absent, t.counted, t.rate === null ? "" : t.rate + "%"]; })));
        } }),
        el("button", { class: "btn secondary", type: "button", text: "Download every class (CSV)", onclick: function () {
          download(slug + "-attendance-by-class.csv", [["Student", "Email", "Enrollment"].concat(rep.sessions.map(function (s) { return stamp(s.starts_at); }))].concat(
            rep.students.map(function (st) { return [st.name, st.email, st.active ? "Active" : "Dropped"].concat(rep.sessions.map(function (s) {
              if (s.open) { return "In progress"; }
              var m = st.marks[s.id]; return STATUS[m] || "";
            })); })));
        } }),
        el("button", { class: "btn quiet", type: "button", text: "Print", onclick: function () { window.print(); } })
      ]));
      nodes.push(el("p", { class: "small muted", text: closed.length + " finished class" + (closed.length === 1 ? "" : "es") + " counted. Attendance rate is present plus late, divided by classes counted; excused classes are left out of the rate. Downloads contain student records, so keep them with your other class records." }));
      nodes.push(el("div", { class: "table-wrap" }, [el("table", {}, [
        el("caption", { text: "Attendance summary" }),
        el("thead", {}, [el("tr", {}, ["Student", "Present", "Late", "Excused", "Absent", "Attendance rate"].map(function (h, i) { return el("th", { scope: "col", class: i ? "num" : null, text: h }); }))]),
        el("tbody", {}, totals.map(function (t) {
          return el("tr", { class: t.st.active ? null : "dropped" }, [
            el("th", { scope: "row" }, [t.st.name, t.st.active ? null : el("span", { class: "small", text: " (dropped)" })]),
            el("td", { class: "num", text: String(t.n.present) }), el("td", { class: "num", text: String(t.n.late) }),
            el("td", { class: "num", text: String(t.n.excused) }), el("td", { class: "num", text: String(t.n.absent) }),
            el("td", { class: "num", text: t.rate === null ? "n/a" : t.rate + "%" })
          ]);
        }))
      ])]));
      render(nodes, c.code + " report");
    });
  }

  /* ---------- settings tab ---------- */
  function tabSettings(c) {
    var nodes = courseHeader(c, "settings");
    nodes.push(el("div", { class: "card" }, [el("h2", { text: "Course settings" }), courseForm(c, function () { S.toast("Settings saved."); viewCourse(c.id, "settings"); })]));
    nodes.push(el("div", { class: "card" }, [
      el("h2", { text: c.archived ? "Restore this course" : "Archive this course" }),
      el("p", { text: c.archived ? "Move this course back to your active list." : "Archiving moves the course out of your active list. Nothing is deleted." }),
      el("button", { class: "btn secondary", type: "button", text: c.archived ? "Restore course" : "Archive course", onclick: function () {
        rpc("att_course_archive", { p_course: c.id, p_archived: !c.archived }).then(function () { S.toast(c.archived ? "Course restored." : "Course archived."); viewCourse(c.id, "settings"); }, showError);
      } })
    ]));
    nodes.push(el("div", { class: "card" }, [
      el("h2", { text: "Delete all records for this course" }),
      el("p", { text: "When grades are final and you no longer need these records, delete them here. This removes the roster, every class and every check-in for this course, permanently. Download the report first if you need a copy." }),
      el("button", { class: "btn secondary", type: "button", text: "Delete this course and its records", onclick: function () {
        S.confirmDialog({ title: "Delete " + c.code + " permanently?", body: "This cannot be undone. To confirm, type the course code: " + c.code, input: "Course code", confirm: "Delete everything" })
          .then(function (typed) {
            if (typed === false) { return; }
            rpc("att_course_purge", { p_course: c.id, p_confirm: typed }).then(function () { S.toast("Course and records deleted."); window.location.hash = "#/"; }, showError);
          });
      } })
    ]));
    render(nodes, c.code + " settings");
  }

  boot();
})();
