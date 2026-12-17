/* Turns pasted or uploaded roster text into [{name, email}]. Handles Course Connect (Moodle) exports,
   spreadsheet pastes (tabs), comma or semicolon lists, and "Name <email>" lines. */
(function (root) {
  "use strict";
  var EMAIL = /[^\s<>,;"'()]+@[^\s<>,;"'()]+\.[^\s<>,;"'()]+/;

  function splitLine(line, delim) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else { q = false; } }
        else { cur += ch; }
      } else if (ch === '"') { q = true; }
      else if (ch === delim) { out.push(cur); cur = ""; }
      else { cur += ch; }
    }
    out.push(cur);
    return out.map(function (c) { return c.replace(/\s+/g, " ").trim(); });
  }

  function flipComma(name) {
    var m = /^([^,]+),\s*(.+)$/.exec(name);
    return m ? (m[2] + " " + m[1]).trim() : name;
  }

  function parseRoster(text, lastFirst) {
    var lines = String(text || "").replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).filter(function (l) { return l.trim() !== ""; });
    var rows = [], skipped = 0, seen = {};
    if (!lines.length) { return { rows: rows, skipped: 0 }; }

    var delim = ",";
    if (lines.some(function (l) { return l.indexOf("\t") >= 0; })) { delim = "\t"; }
    else {
      var semis = 0, commas = 0;
      lines.forEach(function (l) { semis += (l.match(/;/g) || []).length; commas += (l.match(/,/g) || []).length; });
      if (semis > commas) { delim = ";"; }
    }

    var map = null, startAt = 0;
    var head = splitLine(lines[0], delim);
    if (!EMAIL.test(lines[0]) && head.some(function (h) { return /mail/i.test(h); })) {
      map = { first: -1, last: -1, name: -1, email: -1 };
      head.forEach(function (h, i) {
        if (/mail/i.test(h) && map.email < 0) { map.email = i; }
        else if (/first|given/i.test(h) && map.first < 0) { map.first = i; }
        else if (/last|surname|family/i.test(h) && map.last < 0) { map.last = i; }
        else if (/name|student/i.test(h) && map.name < 0) { map.name = i; }
      });
      startAt = 1;
    }

    for (var n = startAt; n < lines.length; n++) {
      var line = lines[n], cells = splitLine(line, delim), name = "", email = "";
      if (map) {
        email = (cells[map.email] || "");
        var em = EMAIL.exec(email); email = em ? em[0] : "";
        if (map.first >= 0 && map.last >= 0) { name = ((cells[map.first] || "") + " " + (cells[map.last] || "")).trim(); }
        else if (map.name >= 0) { name = flipComma(cells[map.name] || ""); }
      } else {
        var found = EMAIL.exec(line);
        if (found) {
          email = found[0];
          var parts = cells.map(function (c) { return c.replace(email, "").replace(/[<>()]/g, "").replace(/^[\s,;]+|[\s,;]+$/g, ""); })
            .filter(function (c) { return c !== "" && !/^\d+$/.test(c); });
          if (parts.length === 1) { name = flipComma(parts[0]); }
          else if (parts.length >= 2) { name = lastFirst ? parts[1] + " " + parts[0] : parts[0] + " " + parts[1]; }
        }
      }
      name = name.replace(/\s+/g, " ").trim();
      email = email.toLowerCase();
      if (!name || !email) { skipped++; continue; }
      if (seen[email]) { continue; }
      seen[email] = true;
      rows.push({ name: name, email: email });
    }
    return { rows: rows, skipped: skipped };
  }

  root.parseRoster = parseRoster;
  if (typeof module !== "undefined" && module.exports) { module.exports = parseRoster; }
})(typeof window !== "undefined" ? window : globalThis);
