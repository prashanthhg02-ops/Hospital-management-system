const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const DATA_DIR = path.join(__dirname, "data");
const PUBLIC_DIR = path.join(__dirname, "public");

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, "hospital.db"));
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    date_of_birth TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('Female', 'Male', 'Non-binary', 'Prefer not to say')),
    phone TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    blood_type TEXT NOT NULL DEFAULT 'Not specified',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    room TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
    appointment_at TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Scheduled'
      CHECK (status IN ('Scheduled', 'Completed', 'Cancelled')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_appointments_at ON appointments(appointment_at);
  CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);
`);

function seedIfEmpty() {
  if (db.prepare("SELECT COUNT(*) AS count FROM patients").get().count > 0) return;

  const addPatient = db.prepare(`
    INSERT INTO patients (name, date_of_birth, gender, phone, email, blood_type)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const addDoctor = db.prepare(`
    INSERT INTO doctors (name, specialty, phone, email, room)
    VALUES (?, ?, ?, ?, ?)
  `);
  const addAppointment = db.prepare(`
    INSERT INTO appointments (patient_id, doctor_id, appointment_at, reason, status)
    VALUES (?, ?, ?, ?, ?)
  `);
  db.exec("BEGIN");
  try {
    [
      ["Olivia Rhye", "1988-04-12", "Female", "(555) 010-2401", "olivia.rhye@example.com", "A+"],
      ["Phoenix Baker", "1979-09-23", "Male", "(555) 010-2402", "phoenix.baker@example.com", "O+"],
      ["Lana Steiner", "1993-01-08", "Female", "(555) 010-2403", "lana.steiner@example.com", "B-"],
      ["Demi Wilkinson", "1985-06-17", "Female", "(555) 010-2404", "demi.wilkinson@example.com", "AB+"],
      ["Candice Wu", "2000-11-02", "Non-binary", "(555) 010-2405", "candice.wu@example.com", "O-"],
    ].forEach((patient) => addPatient.run(...patient));
    [
      ["Dr. Alex Morgan", "Cardiology", "(555) 020-1001", "alex.morgan@care.local", "Room 204"],
      ["Dr. Jamie Chen", "Neurology", "(555) 020-1002", "jamie.chen@care.local", "Room 118"],
      ["Dr. Taylor Reed", "Pediatrics", "(555) 020-1003", "taylor.reed@care.local", "Room 306"],
      ["Dr. Sam Patel", "General Medicine", "(555) 020-1004", "sam.patel@care.local", "Room 102"],
    ].forEach((doctor) => addDoctor.run(...doctor));

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dateAt = (offset, hour) => {
      const date = new Date(today);
      date.setDate(date.getDate() + offset);
      date.setHours(hour, 0, 0, 0);
      return date.toISOString();
    };
    [
      [1, 1, dateAt(0, 9), "Annual heart checkup", "Scheduled"],
      [2, 2, dateAt(0, 10), "Follow-up consultation", "Scheduled"],
      [3, 4, dateAt(0, 11), "Routine health check", "Scheduled"],
      [4, 3, dateAt(1, 9), "Child wellness visit", "Scheduled"],
      [5, 1, dateAt(-1, 14), "ECG review", "Completed"],
    ].forEach((appointment) => addAppointment.run(...appointment));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

seedIfEmpty();

const patientColumns = `
  id, name, date_of_birth AS dateOfBirth, gender, phone, email, blood_type AS bloodType
`;
const doctorColumns = `
  id, name, specialty, phone, email, room
`;
const appointmentSelect = `
  SELECT a.id, a.patient_id AS patientId, p.name AS patientName,
    a.doctor_id AS doctorId, d.name AS doctorName, d.specialty,
    a.appointment_at AS appointmentAt, a.reason, a.status
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN doctors d ON d.id = a.doctor_id
`;

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(Object.assign(new Error("Request body is too large."), { status: 413 }));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function requiredText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw Object.assign(new Error(`${label} is required.`), { status: 400 });
  }
  return value.trim();
}

function validateEmail(value) {
  const email = requiredText(value, "Email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error("Enter a valid email address."), { status: 400 });
  }
  return email;
}

function validatePatient(body) {
  const gender = requiredText(body.gender, "Gender");
  if (!["Female", "Male", "Non-binary", "Prefer not to say"].includes(gender)) {
    throw Object.assign(new Error("Choose a valid gender option."), { status: 400 });
  }
  const dateOfBirth = requiredText(body.dateOfBirth, "Date of birth");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || Number.isNaN(Date.parse(dateOfBirth))) {
    throw Object.assign(new Error("Enter a valid date of birth."), { status: 400 });
  }
  return [
    requiredText(body.name, "Name"),
    dateOfBirth,
    gender,
    requiredText(body.phone, "Phone"),
    validateEmail(body.email),
    requiredText(body.bloodType || "Not specified", "Blood type"),
  ];
}

function validateDoctor(body) {
  return [
    requiredText(body.name, "Name"),
    requiredText(body.specialty, "Specialty"),
    requiredText(body.phone, "Phone"),
    validateEmail(body.email),
    requiredText(body.room, "Room"),
  ];
}

function validateAppointment(body) {
  const patientId = Number(body.patientId);
  const doctorId = Number(body.doctorId);
  if (!Number.isInteger(patientId) || !db.prepare("SELECT id FROM patients WHERE id = ?").get(patientId)) {
    throw Object.assign(new Error("Select an existing patient."), { status: 400 });
  }
  if (!Number.isInteger(doctorId) || !db.prepare("SELECT id FROM doctors WHERE id = ?").get(doctorId)) {
    throw Object.assign(new Error("Select an existing doctor."), { status: 400 });
  }
  const appointmentAt = requiredText(body.appointmentAt, "Appointment date and time");
  if (Number.isNaN(Date.parse(appointmentAt))) {
    throw Object.assign(new Error("Enter a valid appointment date and time."), { status: 400 });
  }
  const conflict = db.prepare(`
    SELECT id FROM appointments
    WHERE doctor_id = ? AND appointment_at = ? AND status = 'Scheduled'
  `).get(doctorId, appointmentAt);
  if (conflict) {
    throw Object.assign(new Error("This doctor already has an appointment at that time."), { status: 409 });
  }
  return [
    patientId,
    doctorId,
    new Date(appointmentAt).toISOString(),
    requiredText(body.reason, "Reason"),
  ];
}

function getDashboard() {
  const today = new Date();
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const counts = {
    patients: db.prepare("SELECT COUNT(*) AS count FROM patients").get().count,
    doctors: db.prepare("SELECT COUNT(*) AS count FROM doctors").get().count,
    appointmentsToday: db.prepare(`
      SELECT COUNT(*) AS count FROM appointments
      WHERE appointment_at >= ? AND appointment_at < ? AND status = 'Scheduled'
    `).get(start.toISOString(), end.toISOString()).count,
    completed: db.prepare("SELECT COUNT(*) AS count FROM appointments WHERE status = 'Completed'").get().count,
  };
  const upcoming = db.prepare(`
    ${appointmentSelect}
    WHERE a.appointment_at >= ? AND a.status = 'Scheduled'
    ORDER BY a.appointment_at ASC LIMIT 6
  `).all(new Date().toISOString());
  return { counts, upcoming };
}

async function handleApi(request, response, url) {
  const { pathname } = url;
  const method = request.method;

  if (method === "GET" && pathname === "/api/dashboard") {
    return sendJson(response, 200, getDashboard());
  }
  if (method === "GET" && pathname === "/api/patients") {
    const search = (url.searchParams.get("search") || "").trim();
    const patients = search
      ? db.prepare(`SELECT ${patientColumns} FROM patients WHERE name LIKE ? OR email LIKE ? OR phone LIKE ? ORDER BY name`)
        .all(`%${search}%`, `%${search}%`, `%${search}%`)
      : db.prepare(`SELECT ${patientColumns} FROM patients ORDER BY name`).all();
    return sendJson(response, 200, patients);
  }
  if (method === "POST" && pathname === "/api/patients") {
    const values = validatePatient(await readBody(request));
    const result = db.prepare(`
      INSERT INTO patients (name, date_of_birth, gender, phone, email, blood_type)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(...values);
    return sendJson(response, 201, db.prepare(`SELECT ${patientColumns} FROM patients WHERE id = ?`).get(result.lastInsertRowid));
  }
  if (method === "GET" && pathname === "/api/doctors") {
    const doctors = db.prepare(`SELECT ${doctorColumns} FROM doctors ORDER BY name`).all();
    return sendJson(response, 200, doctors);
  }
  if (method === "POST" && pathname === "/api/doctors") {
    const values = validateDoctor(await readBody(request));
    const result = db.prepare(`
      INSERT INTO doctors (name, specialty, phone, email, room) VALUES (?, ?, ?, ?, ?)
    `).run(...values);
    return sendJson(response, 201, db.prepare(`SELECT ${doctorColumns} FROM doctors WHERE id = ?`).get(result.lastInsertRowid));
  }
  if (method === "GET" && pathname === "/api/appointments") {
    const status = url.searchParams.get("status");
    const appointments = status && ["Scheduled", "Completed", "Cancelled"].includes(status)
      ? db.prepare(`${appointmentSelect} WHERE a.status = ? ORDER BY a.appointment_at DESC`).all(status)
      : db.prepare(`${appointmentSelect} ORDER BY a.appointment_at DESC`).all();
    return sendJson(response, 200, appointments);
  }
  if (method === "POST" && pathname === "/api/appointments") {
    const values = validateAppointment(await readBody(request));
    const result = db.prepare(`
      INSERT INTO appointments (patient_id, doctor_id, appointment_at, reason)
      VALUES (?, ?, ?, ?)
    `).run(...values);
    return sendJson(response, 201, db.prepare(`${appointmentSelect} WHERE a.id = ?`).get(result.lastInsertRowid));
  }

  const statusMatch = pathname.match(/^\/api\/appointments\/(\d+)\/status$/);
  if (method === "PATCH" && statusMatch) {
    const body = await readBody(request);
    const status = requiredText(body.status, "Status");
    if (!["Scheduled", "Completed", "Cancelled"].includes(status)) {
      throw Object.assign(new Error("Choose a valid appointment status."), { status: 400 });
    }
    const result = db.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(status, Number(statusMatch[1]));
    if (!result.changes) return sendJson(response, 404, { error: "Appointment not found." });
    return sendJson(response, 200, db.prepare(`${appointmentSelect} WHERE a.id = ?`).get(Number(statusMatch[1])));
  }

  return sendJson(response, 404, { error: "API endpoint not found." });
}

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function serveStatic(response, pathname) {
  const requested = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const filePath = path.resolve(PUBLIC_DIR, `.${requested}`);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    response.writeHead(403);
    return response.end("Forbidden");
  }
  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      return response.end("Not found");
    }
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
    } else if (request.method === "GET") {
      serveStatic(response, url.pathname);
    } else {
      sendJson(response, 405, { error: "Method not allowed." });
    }
  } catch (error) {
    const status = error.status || (error.code === "SQLITE_CONSTRAINT_UNIQUE" ? 409 : 500);
    if (status >= 500) console.error(error);
    sendJson(response, status, {
      error: error.code === "SQLITE_CONSTRAINT_UNIQUE"
        ? "That email address is already registered."
        : status >= 500 ? "An unexpected server error occurred." : error.message,
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Hospital management system is running at http://${HOST}:${PORT}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
