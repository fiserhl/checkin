# Classroom check-in

Students scan a QR code on the classroom screen to record attendance. Built for the Else School of Management.

## Pages

| Page | Who uses it | What it does |
|------|-------------|--------------|
| `index.html` | Students | Opens when they scan the code. First time on a phone they type their Millsaps email; after that the phone is recognized. |
| `instructor.html` | Instructors | Sign in, add courses and rosters, start check-in, fix records, download reports. |
| `present.html` | Instructors | The classroom screen: a QR code that changes every 10 seconds, plus a head count. No names are shown. |

## How it is put together

- The pages are plain HTML, CSS and JavaScript. Fonts, logos and libraries are stored in `assets/`, so nothing loads from any third party.
- Attendance data lives in the `attendance` schema of the Else School Operations Supabase project. That schema is not exposed to the internet. The pages can only call the `att_*` functions, and each function checks who is asking.
- Students can call exactly two functions (check in, and register a phone). Everything else requires an instructor sign-in, and an instructor can only see their own courses.
- No student data is stored in this folder or on GitHub.

## What is stored

Name, Millsaps email, check-in time, status (present, late, excused, absent), instructor notes, and a scrambled one-way fingerprint of the random key kept on each student's phone. No student ID numbers, no location, no grades.

## Housekeeping

- Sign-in lasts only for the browser tab. Closing the tab signs you out.
- Instructor corrections are written to an audit log.
- At the end of term: Settings, then "Delete this course and its records", removes the roster and every check-in for that course.
