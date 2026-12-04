const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const modal = $("#record-modal");
const form = $("#record-form");
const fields = $("#modal-fields");
const formError = $("#form-error");
let toastTimer;
let patientSearchTimer;

const patientFields = [
  { name: "name", label: "Full name", placeholder: "e.g. Jordan Lee", required: true, full: true },
  { name: "dateOfBirth", label: "Date of birth", type: "date", required: true },
  { name: "gender", label: "Gender", type: "select", required: true, options: ["Female", "Male", "Non-binary", "Prefer not to say"] },
  { name: "phone", label: "Phone number", type: "tel", placeholder: "(555) 010-0000", required: true },
  { name: "email", label: "Email address", type: "email", placeholder: "name@example.com", required: true },
  { name: "bloodType", label: "Blood type", type: "select", options: ["Not specified", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
];
const doctorFields = [
  { name: "name", label: "Full name", placeholder: "e.g. Dr. Jordan Lee", required: true, full: true },
  { name: "specialty", label: "Specialty", placeholder: "e.g. Cardiology", required: true },
  { name: "room", label: "Room", placeholder: "e.g. Room 204", required: true },
  { name: "phone", label: "Phone number", type: "tel", placeholder: "(555) 020-0000", required: true },
  { name: "email", label: "Email address", type: "email", placeholder: "doctor@care.local", required: true, full: true },
];

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function formatDate(value, options = { month: "short", day: "numeric", year: "numeric" }) {
  return new Intl.DateTimeFormat(undefined, options).format(new Date(value));
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function person(name, detail = "") {
  const color = name.length % 4;
  return `<div class="person-cell"><span class="person-avatar color-${color}">${escapeHtml(initials(name))}</span><span>${escapeHtml(name)}${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</span></div>`;
}

function statusBadge(status) {
  return `<span class="status status-${status.toLowerCase()}">${escapeHtml(status)}</span>`;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function showError(message) {
  formError.textContent = message;
  formError.classList.remove("hidden");
}

function renderFields(definitions, extraOptions = {}) {
  fields.innerHTML = definitions.map((field) => {
    const options = field.options || extraOptions[field.name];
    let control;
    if (options) {
      control = `<select id="field-${field.name}" name="${field.name}" ${field.required ? "required" : ""}><option value="">Select ${escapeHtml(field.label.toLowerCase())}</option>${options.map((option) => typeof option === "string"
        ? `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`
        : `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join("")}</select>`;
    } else {
      control = `<input id="field-${field.name}" name="${field.name}" type="${field.type || "text"}" ${field.placeholder ? `placeholder="${escapeHtml(field.placeholder)}"` : ""} ${field.required ? "required" : ""}>`;
    }
    return `<div class="field${field.full ? " full" : ""}"><label for="field-${field.name}">${escapeHtml(field.label)}${field.required ? " *" : ""}</label>${control}</div>`;
  }).join("");
}

async function openForm(kind) {
  form.reset();
  formError.classList.add("hidden");
  if (kind === "patient") {
    $("#modal-eyebrow").textContent = "PATIENT RECORD";
    $("#modal-title").textContent = "Add a patient";
    $("#modal-description").textContent = "Enter the patient’s information below.";
    $("#modal-submit").textContent = "Save patient";
    renderFields(patientFields);
  } else if (kind === "doctor") {
    $("#modal-eyebrow").textContent = "CARE TEAM";
    $("#modal-title").textContent = "Add a doctor";
    $("#modal-description").textContent = "Add a doctor and their contact details.";
    $("#modal-submit").textContent = "Save doctor";
    renderFields(doctorFields);
  } else {
    $("#modal-eyebrow").textContent = "SCHEDULING";
    $("#modal-title").textContent = "New appointment";
    $("#modal-description").textContent = "Choose a patient, doctor and appointment time.";
    $("#modal-submit").textContent = "Book appointment";
    const [patients, doctors] = await Promise.all([api("/api/patients"), api("/api/doctors")]);
    renderFields([
      { name: "patientId", label: "Patient", required: true, full: true },
      { name: "doctorId", label: "Doctor", required: true, full: true },
      { name: "appointmentAt", label: "Date & time", type: "datetime-local", required: true, full: true },
      { name: "reason", label: "Reason for visit", placeholder: "e.g. Annual checkup", required: true, full: true },
    ], {
      patientId: patients.map((patient) => ({ value: patient.id, label: patient.name })),
      doctorId: doctors.map((doctor) => ({ value: doctor.id, label: `${doctor.name} · ${doctor.specialty}` })),
    });
    const appointmentDate = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    $("#field-appointmentAt").value = appointmentDate.toISOString().slice(0, 16);
    $("#field-appointmentAt").min = appointmentDate.toISOString().slice(0, 16);
  }
  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");
}

function switchView(name) {
  $$(".view").forEach((view) => view.classList.toggle("active", view.id === `view-${name}`));
  $$(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.view === name));
  $("#breadcrumb-current").textContent = { dashboard: "Overview", patients: "Patients", doctors: "Doctors", appointments: "Appointments" }[name];
  if (name === "dashboard") loadDashboard();
  if (name === "patients") loadPatients($("#patient-search").value);
  if (name === "doctors") loadDoctors();
  if (name === "appointments") loadAppointments($("#appointment-filter").value);
}

async function loadDashboard() {
  try {
    const { counts, upcoming } = await api("/api/dashboard");
    $("#stat-patients").textContent = counts.patients;
    $("#stat-doctors").textContent = counts.doctors;
    $("#stat-appointments").textContent = counts.appointmentsToday;
    $("#stat-completed").textContent = counts.completed;
    $("#patient-nav-count").textContent = counts.patients;
    $("#upcoming-body").innerHTML = upcoming.map((appointment) => `
      <tr>
        <td>${person(appointment.patientName)}</td>
        <td>${escapeHtml(appointment.doctorName)}</td>
        <td>${formatDateTime(appointment.appointmentAt)}</td>
        <td>${statusBadge(appointment.status)}</td>
      </tr>`).join("");
    $("#upcoming-empty").classList.toggle("hidden", upcoming.length > 0);
  } catch (error) {
    showToast(error.message);
  }
}

async function loadPatients(search = "") {
  try {
    const patients = await api(`/api/patients?search=${encodeURIComponent(search)}`);
    $("#patients-count").textContent = patients.length;
    $("#patient-nav-count").textContent = patients.length;
    $("#patients-body").innerHTML = patients.map((patient) => `
      <tr>
        <td>${person(patient.name, patient.email)}</td>
        <td>${formatDate(patient.dateOfBirth)}</td>
        <td>${escapeHtml(patient.gender)}</td>
        <td>${escapeHtml(patient.phone)}</td>
        <td>${escapeHtml(patient.bloodType)}</td>
      </tr>`).join("");
    $("#patients-empty").classList.toggle("hidden", patients.length > 0);
  } catch (error) {
    showToast(error.message);
  }
}

async function loadDoctors() {
  try {
    const doctors = await api("/api/doctors");
    $("#doctors-grid").innerHTML = doctors.map((doctor, index) => `
      <article class="doctor-card">
        <div class="doctor-card-head"><span class="doctor-avatar color-${index % 4}">${escapeHtml(initials(doctor.name))}</span><div><h3>${escapeHtml(doctor.name)}</h3><p>${escapeHtml(doctor.specialty)}</p></div></div>
        <div class="doctor-divider"></div>
        <div class="doctor-detail"><span>Office</span><strong>${escapeHtml(doctor.room)}</strong></div>
        <div class="doctor-detail"><span>Phone</span><strong>${escapeHtml(doctor.phone)}</strong></div>
        <div class="doctor-detail"><span>Email</span><strong>${escapeHtml(doctor.email)}</strong></div>
      </article>`).join("");
    $("#doctors-empty").classList.toggle("hidden", doctors.length > 0);
  } catch (error) {
    showToast(error.message);
  }
}

async function loadAppointments(status = "") {
  try {
    const appointments = await api(`/api/appointments${status ? `?status=${encodeURIComponent(status)}` : ""}`);
    $("#appointments-count").textContent = appointments.length;
    $("#appointments-body").innerHTML = appointments.map((appointment) => `
      <tr>
        <td>${person(appointment.patientName)}</td>
        <td>${escapeHtml(appointment.doctorName)}</td>
        <td>${escapeHtml(appointment.specialty)}</td>
        <td>${formatDateTime(appointment.appointmentAt)}</td>
        <td>${escapeHtml(appointment.reason)}</td>
        <td>${appointment.status === "Scheduled"
          ? `<select class="status-select" data-appointment-id="${appointment.id}" aria-label="Update appointment status" style="border:0;background:#edf6f1;color:#538b76;border-radius:14px;padding:5px 7px;font-size:9px"><option selected>Scheduled</option><option>Completed</option><option>Cancelled</option></select>`
          : statusBadge(appointment.status)}</td>
      </tr>`).join("");
    $("#appointments-empty").classList.toggle("hidden", appointments.length > 0);
  } catch (error) {
    showToast(error.message);
  }
}

async function createRecord(event) {
  event.preventDefault();
  const submit = $("#modal-submit");
  submit.disabled = true;
  formError.classList.add("hidden");
  const payload = Object.fromEntries(new FormData(form).entries());
  if (payload.appointmentAt) payload.appointmentAt = new Date(payload.appointmentAt).toISOString();
  const kind = $("#modal-title").textContent;
  const endpoint = kind.includes("patient") ? "/api/patients" : kind.includes("doctor") ? "/api/doctors" : "/api/appointments";
  try {
    await api(endpoint, { method: "POST", body: JSON.stringify(payload) });
    modal.close();
    showToast(kind.includes("appointment") ? "Appointment booked successfully." : kind.includes("doctor") ? "Doctor added successfully." : "Patient added successfully.");
    await Promise.all([loadDashboard(), loadPatients($("#patient-search").value), loadDoctors(), loadAppointments($("#appointment-filter").value)]);
  } catch (error) {
    showError(error.message);
  } finally {
    submit.disabled = false;
  }
}

async function updateAppointmentStatus(event) {
  const select = event.target.closest(".status-select");
  if (!select) return;
  const id = select.dataset.appointmentId;
  try {
    await api(`/api/appointments/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: select.value }),
    });
    showToast(`Appointment marked ${select.value.toLowerCase()}.`);
    await Promise.all([loadAppointments($("#appointment-filter").value), loadDashboard()]);
  } catch (error) {
    showToast(error.message);
    loadAppointments($("#appointment-filter").value);
  }
}

function init() {
  const now = new Date();
  $("#today-label").textContent = formatDate(now, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  $("#heading-date").textContent = formatDate(now, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).toUpperCase();
  $$(".nav-link").forEach((link) => link.addEventListener("click", () => switchView(link.dataset.view)));
  $$("[data-view-link]").forEach((link) => link.addEventListener("click", () => switchView(link.dataset.viewLink)));
  $$("[data-action]").forEach((button) => button.addEventListener("click", () => {
    const kind = button.dataset.action === "new-patient" ? "patient" : button.dataset.action === "new-doctor" ? "doctor" : "appointment";
    openForm(kind).catch((error) => showToast(error.message));
  }));
  $(".modal-close").addEventListener("click", () => modal.close());
  $(".modal-cancel").addEventListener("click", () => modal.close());
  form.addEventListener("submit", createRecord);
  $("#patient-search").addEventListener("input", (event) => {
    clearTimeout(patientSearchTimer);
    patientSearchTimer = setTimeout(() => loadPatients(event.target.value), 180);
  });
  $("#appointment-filter").addEventListener("change", (event) => loadAppointments(event.target.value));
  $("#appointments-body").addEventListener("change", updateAppointmentStatus);
  loadDashboard();
}

init();
