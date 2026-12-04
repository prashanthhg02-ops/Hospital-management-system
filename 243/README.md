# CarePoint Hospital Management System

A lightweight hospital management app for maintaining patient and doctor directories, booking appointments, and tracking visit status. It uses a local SQLite database and Node.js built-in modules; no database server or third-party packages are required.

## Requirements

- Node.js 22.5 or newer (uses the built-in `node:sqlite` module)

## Run locally

```powershell
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Set `PORT` to change the port, for example `$env:PORT=3001; npm start`.

The app creates `data/hospital.db` on first launch and seeds a small set of sample patients, doctors, and appointments when the patient table is empty. The database file is local and is not committed.

## Features

- Dashboard with patient, doctor, appointment, and completed-visit counts
- Patient records with search by name, email, or phone
- Doctor directory with specialty and contact details
- Appointment scheduling with patient/doctor selection and conflict detection
- Appointment status updates for scheduled, completed, and cancelled visits
- SQLite foreign keys, constraints, and indexes for reliable records

## API

- `GET /api/dashboard`
- `GET /api/patients?search=...` and `POST /api/patients`
- `GET /api/doctors` and `POST /api/doctors`
- `GET /api/appointments?status=...` and `POST /api/appointments`
- `PATCH /api/appointments/:id/status`

This starter app is intended for local demonstration and does not include authentication or production healthcare privacy/security controls. Do not enter real patient information.
