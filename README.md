# Appointment Management System

A web app for receptionists at a hospital or specialist clinic to manage doctor appointments. It finds free slots and lets the receptionist book, reschedule, cancel and complete appointments without double-booking. An optional AI assistant turns a plain-English request into real free slots.

Built as a pre-screening assessment for an AI Engineering Intern role.

> **Status:** complete, and runs on your own computer with one command. It is not deployed online.

## Contents

- [The problem](#the-problem)
- [Business value](#business-value)
- [Features](#features)
- [Design](#design)
- [Architecture](#architecture)
- [Data model](#data-model)
- [Booking rules](#booking-rules)
- [Messages to patients and doctors](#messages-to-patients-and-doctors)
- [Time handling](#time-handling)
- [Preventing double-booking](#preventing-double-booking)
- [AI booking assistant](#ai-booking-assistant)
- [API](#api)
- [Security and privacy](#security-and-privacy)
- [Project structure](#project-structure)
- [Running locally](#running-locally)
- [Testing](#testing)
- [Use of AI](#use-of-ai)
- [Known limitations](#known-limitations)

## The problem

A receptionist needs to know quickly when a doctor is free, and must not give the same time to two patients. The system checks working hours and existing appointments before every booking and explains why when a booking is refused.

## Business value

The system is designed to protect a clinic's most limited resource: doctors' time. The benefits below are expected, and have not been measured in a real clinic.

| Clinic problem | How the system helps | Expected benefit |
|---|---|---|
| Two patients are given the same time | Checks for doctor and patient clashes | Fewer complaints and less rearranging |
| Patients wait while staff search for a time | Shows free slots for the chosen doctor and date | Shorter booking calls |
| Cancelled slots stay empty | Makes the slot available again straight away | More chances to fill it |
| Appointments are made outside working hours | Checks the doctor's hours on every booking | Less disruption for doctors |
| A patient needs a specialty, not a certain doctor | The assistant searches all matching active doctors | Easier to find a suitable time |

Reliable booking provides most of the value. The AI assistant makes spoken-style requests easier to enter, and the normal form remains available for simple bookings.

A clinic could measure success by:

- average time per booking, comparing the form with the assistant
- share of available slots filled
- cancelled slots that are rebooked
- double-bookings per month, with a target of zero
- how often receptionists correct the assistant

### What it doesn't do yet

This version is not expected to reduce no-shows or bring in new patients on its own. These additions could help a clinic grow, and are left for future work:

- **SMS reminders**, to reduce missed appointments
- **A waiting list**, to offer cancelled slots automatically
- **Patient self-booking**, available after hours
- **Reports**, showing busy times and empty slots
- **Integration** with the practice software a clinic already uses

## Features

| Area | What the receptionist can do |
|---|---|
| Login | Sign in with a single receptionist role |
| Day view | The day's appointments as cards in time order, with a doctor filter and counts by status |
| Booking | Choose a doctor, date, duration, free time, patient and description, or click a free time on a doctor's schedule |
| Appointments | Open one to see who booked it, then reschedule, cancel or mark as completed |
| Messages | Automatic messages to the patient and doctor when an appointment is booked, rescheduled or cancelled, and a welcome for each new patient and doctor, all listed on a Messages page |
| Doctors | Add and edit doctors, with an optional email and phone for messages. Each doctor's schedule page shows their week as a time grid, with working hours set per day, including breaks |
| Patients | A full-width table with date of birth, age, phone and email. Search by name or phone, add and edit. New patients are added here, not in the booking form |
| AI assistant | Type or say a request in plain English, check it, and choose from real free times |

Every save shows a short confirmation, such as "Booked: Grace Murphy with Dr Perera, Friday, 11 December 2026 at 9:15 am."

## Design

The style follows patterns shared by clinic and health websites, including Cliniko, Jane, Halaxy, HotDoc, Healthdirect and the NHS design system:

- A grey-tinted page with dark text, which the NHS recommends to reduce glare, one blue for actions, green for success and red for errors only.
- A top bar with three clearly labelled sections and icons.
- Appointments as cards in time order, and each doctor's week laid out like an appointment book, with time down the side.
- Errors in working hours listed in a summary at the top, linked to each day, as the NHS error summary pattern recommends.
- Status shown with a word as well as a colour, so colour is never the only signal.
- A yellow and black focus ring for keyboard users, and a link to skip the header.
- Dates written out in full, because 04/12 and 12/04 are easy to confuse.

## Architecture

```mermaid
flowchart LR
    R[Receptionist] --> UI[React frontend]
    UI -->|JSON and JWT| API[FastAPI routes]
    API --> B[Booking service]
    API --> A[AI assistant]
    A -->|text, date and doctor list| G[LLM provider]
    G -->|structured intent| A
    A -->|validated intent| B
    API --> DB[(Database)]
    B --> DB
```

- **Frontend:** shows the screens and sends requests. It does not decide whether a booking is valid.
- **API:** checks login and input, then calls the services.
- **Booking service:** the one place that holds availability and booking rules.
- **AI assistant:** parses text only. It cannot book, and its slots come from the booking service.

| Part | Technology | Why |
|---|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic v2 | Clear validation and a good fit for the AI feature |
| Frontend | React, TypeScript, Vite, Tailwind | Typed UI code and quick local development |
| Database | SQLite locally, Postgres for a shared server | No database install to run it |
| AI | Groq `gpt-oss-120b` by default, Gemini optional | Chosen by the [comparison below](#comparing-the-ai-models); the provider is a setting |
| Tests | pytest and vitest | Backend rules and frontend time formatting |

The backend also runs on Postgres, set with `DATABASE_URL`. The booking race protection was tested there.

## Data model

```mermaid
erDiagram
    DOCTOR ||--o{ WORKING_HOURS : has
    DOCTOR ||--o{ APPOINTMENT : receives
    PATIENT ||--o{ APPOINTMENT : attends
    USER {
        int id
        string email
        string password_hash
        string name
    }
    DOCTOR {
        int id
        string name
        string specialty
        bool active
    }
    WORKING_HOURS {
        int id
        int doctor_id
        int weekday
        time start_time
        time end_time
    }
    PATIENT {
        int id
        string full_name
        string phone
        date date_of_birth
        string email "optional"
    }
    APPOINTMENT {
        int id
        int doctor_id
        int patient_id
        datetime start_at
        datetime end_at
        string reason
        string status
        datetime created_at
        datetime updated_at
    }
```

An appointment starts as `booked` and can become `cancelled` or `completed`. Only a booked appointment can be rescheduled, cancelled or completed. It cannot be completed before its start time.

## Booking rules

1. The doctor must be active.
2. The duration must be 15, 30, 45 or 60 minutes.
3. The start must be on the 15-minute grid.
4. The start cannot be in the past.
5. The appointment must fit fully inside one working-hour block for that weekday.
6. It cannot overlap another non-cancelled appointment for the same doctor.
7. It cannot overlap another non-cancelled appointment for the same patient.

Rescheduling runs the same rules and ignores the appointment being moved. Cancelling frees the slot. A broken rule returns HTTP 409 with a message the UI shows.

Two appointments overlap when:

```text
existing.start < new.end AND existing.end > new.start
```

Intervals are half-open, `[start, end)`, so a 09:00 to 09:30 appointment and a 09:30 to 10:00 appointment do not clash.

## Messages to patients and doctors

Patients and doctors ask reception to book, move or cancel an appointment. When the receptionist saves the change, messages are written automatically:

| Event | Patient | Doctor |
|---|---|---|
| Booked | Date, time, doctor and length, with a request to arrive 10 minutes early | Patient, time, length and description |
| Rescheduled | The old and new times | The old and new times |
| Cancelled | The cancelled time, and to call reception to rebook | The cancelled time |
| New patient or doctor | A welcome with what to expect and how to make changes | A welcome explaining that reception sets working hours |

- Patients get an SMS to their phone. Doctors get an email, or an SMS if they have no email.
- A doctor with no email or phone is flagged on the Doctors page, and their message is marked as not sent instead of being lost.
- Completing an appointment sends nothing.
- Messages are saved after the change itself. If saving a message fails, the change still stands and the error is logged.

**Demo mode:** messages are recorded and shown on the Messages page, but not sent, because every phone number and email here is invented. Connecting a real SMS or email service, such as Twilio or an email provider, would add one sending step to `backend/app/services/messages.py`.

## Time handling

- The clinic timezone is `Australia/Melbourne`.
- Working hours are stored as clinic-local times. Appointments are stored in UTC.
- Conversion happens for each date, so daylight saving changes are handled.
- API times end in `Z`, and the UI always shows clinic time, even if the browser is elsewhere.

Example: 9:00 am on 7 December 2026 in Melbourne is `2026-12-06T22:00:00Z`.

## Preventing double-booking

Checking for a clash and then saving is not enough, because two requests could pass the check at the same moment. The design adds:

- **Row locks:** on Postgres, the doctor and patient rows are locked while a booking is checked and saved.
- **A unique index:** one doctor cannot have two non-cancelled appointments with the same start. This also works on SQLite.

SQLite does not support these row locks, so the local version cannot fully prevent two simultaneous, partly overlapping requests with different start times.

## AI booking assistant

Example request: "Dr Perera next Tuesday afternoon, 30 min follow-up for Nimal"

The request can be typed or spoken. A spoken request is recorded in the browser, for up to 30 seconds, and turned into text by Whisper (`whisper-large-v3-turbo`) on Groq. The text appears in the box for the receptionist to check, and is never searched automatically, because speech recognition can mishear names.

```mermaid
sequenceDiagram
    actor R as Receptionist
    participant A as Assistant API
    participant G as LLM provider
    participant B as Booking service
    R->>A: Plain-English request
    A->>G: Text, today's date and doctor list
    G-->>A: Structured intent
    A->>A: Validate the intent
    A->>B: Find free slots
    B-->>A: Real free slots
    A-->>R: Up to 5 choices
    R->>B: Confirm through the normal booking endpoint
    B-->>R: Booked, or a clear refusal
```

The intent can contain a doctor or specialty, date range, part of day, duration, patient search text and reason.

| Situation | Behaviour |
|---|---|
| Invalid output from the model | Ask the receptionist to rephrase |
| Unknown doctor, past date or invalid duration | Discard that value and ask for it |
| Missing details | Open the booking form with the known fields filled in |
| Provider timeout or quota error | Ask the receptionist to book manually |
| No API key | Hide the assistant; everything else still works |

The LLM never decides availability and never writes to the database.

## API

All routes except login and health need a bearer token.

| Method and path | Purpose |
|---|---|
| `GET /health` | Health check |
| `POST /auth/login` | Sign in and get a token |
| `GET /auth/me` | Current user |
| `GET, POST /doctors` | List or add doctors |
| `PATCH /doctors/{id}` | Edit a doctor |
| `GET, PUT /doctors/{id}/working-hours` | Read or replace weekly hours |
| `GET /doctors/{id}/availability?date&duration` | Free slots |
| `GET, POST /patients` | Search or add patients |
| `PATCH /patients/{id}` | Edit a patient |
| `GET, POST /appointments` | List by day and optional doctor, or book |
| `PATCH /appointments/{id}` | Reschedule |
| `POST /appointments/{id}/cancel` | Cancel |
| `POST /appointments/{id}/complete` | Mark completed |
| `GET /assistant/status` | Whether the assistant is enabled |
| `POST /assistant/parse` | Turn text into an intent and free slots |
| `POST /assistant/transcribe` | Turn a short recording into text |
| `GET /messages` | Recent messages, filtered by recipient or appointment |

Main errors: `401` not signed in, `404` not found, `409` booking rule broken, `422` invalid input, `503` assistant disabled. FastAPI will also serve interactive API docs at `/docs`.

## Security and privacy

- Passwords are hashed with bcrypt, and tokens expire after 8 hours.
- One role: a signed-in receptionist can manage appointments, doctors and patients, but cannot delete anything. Cancelling keeps the record.
- Each appointment records who booked it and who changed it last.
- Sign-in locks for 15 minutes after 5 failed attempts for the same email and address.
- The assistant allows 10 requests a minute per person, and 100 a day for the whole site, typed and spoken together. This keeps within Groq's free daily quota. Booking with the form is never limited.
- API replies tell browsers not to guess file types, not to show the app inside other sites, and not to store replies.
- Secrets come from environment variables and are never committed.
- Only the request text, today's date and the doctor list are sent to the LLM provider. Stored patient records are not sent.
- The request text or recording may include a patient name. Use synthetic names only.
- All seed data will be synthetic.

## Project structure

The folders will contain:

```text
backend/
  app/
    routers/      API endpoints
    services/     booking and availability rules
    ai/           intent, LLM providers and assistant
    models.py     database tables
    schemas.py    request and response models
    clock.py      timezone conversion
    security.py   passwords and tokens
  tests/          backend tests
  evals/          assistant evaluation cases
  seed.py         synthetic demo data
frontend/
  src/
    pages/        Login, DayView, Doctors, Patients
    components/   BookDialog, AppointmentCard, AssistantBox
    api.ts        API client
    time.ts       clinic time formatting
```

## Running locally

You need Git, Python 3.12 or newer and Node.js 20.19 or newer, on macOS or Linux. On Windows, use WSL. No database install is needed.

```bash
git clone https://github.com/Hanan0014/appointment-system.git
cd appointment-system
./run.sh
```

Then open http://localhost:5173 and sign in with `reception@clinic.test` / `demo1234`. All data is synthetic.

`run.sh` checks your Python and Node versions, installs the packages, creates `backend/.env` from the example, adds demo data, and starts the backend and the frontend. The first run takes a few minutes. Press Ctrl+C to stop both. Running it again skips what is already done.

- **AI assistant and voice input:** optional. Add a free Groq key as `GROQ_API_KEY` in `backend/.env`, then run the script again. Without a key, the assistant is hidden and everything else works.
- **Other ports:** `BACKEND_PORT=8001 FRONTEND_PORT=5174 ./run.sh`
- **Fresh demo data:** `cd backend && .venv/bin/python seed.py --reset` deletes everything and starts again.
- **API documentation:** http://localhost:8000/docs while it runs.

<details>
<summary>Running it without the script</summary>

Backend, in one terminal:

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/python seed.py
.venv/bin/uvicorn app.main:app --reload
```

Frontend, in another:

```bash
cd frontend
npm ci
npm run dev
```

On Windows without WSL, use `.venv\Scripts\` in place of `.venv/bin/`.
</details>

Settings, all optional when running locally:

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | Backend | Database connection, SQLite by default |
| `JWT_SECRET` | Backend | Signs login tokens |
| `APP_ENV` | Backend | `dev` or `prod` |
| `FRONTEND_ORIGIN` | Backend | Allowed frontend address |
| `LLM_MODEL` | Backend | Model name, optional |
| `GROQ_API_KEY` | Backend | Enables the assistant and voice input, optional |
| `VITE_API_URL` | Frontend | Backend address |

## Testing

```bash
cd backend && .venv/bin/pytest            # 411 tests
cd frontend && npm test                   # 34 unit tests
cd frontend && npm run test:e2e           # 163 browser tests, needs Google Chrome
```

The browser tests start their own backend and frontend on other ports, with their own database, so they never touch your data.


- **Booking rules:** boundaries, overlaps, split shifts, past times and every status change.
- **Time:** Melbourne summer, winter and daylight saving changes.
- **API:** login, validation, conflicts and time formats.
- **Concurrency:** two simultaneous bookings produce one success and one refusal.
- **AI:** fake provider tests, plus the [model comparison](#comparing-the-ai-models).
- **Frontend:** clinic time shown correctly from another timezone.
- **Limits and security:** login lock, assistant limits, security headers and who changed what.
- **Browser:** 163 Playwright tests in Chrome cover every page, the validation and error messages, broken connections, the limits and voice input with a fake microphone. They use a separate database, a fixed clock and a fake AI. A recorder fails the run if any enabled button, link or field that appeared was never used (119 of 119 used).

On 4 December 2026: 411 backend tests, 34 frontend unit tests and 163 browser tests passed.

### Comparing the AI models

There are 60 synthetic requests with expected answers. 40 were used to improve the prompt. The other 20 were kept back, then run 3 times on each model with a fixed prompt. Replies are scored after the app's own checks, because that is what the receptionist sees. Run on 3 and 4 December 2026.

| Final test, 60 calls per model | Groq `gpt-oss-120b` | Gemini `3.5-flash-lite` |
|---|---|---|
| Fully correct | 60 of 60 | 57 of 60 |
| Wrong doctor or date | 0 | 0 |
| Invented a value | 0 | 2 |
| Call failed | 0 | 1 |
| Median time | 1.2 s | 6.1 s |
| 95th percentile time | 2.7 s | 11.7 s |
| Estimated cost per 1,000 requests | $0.58 | $0.47 |

Groq was chosen: no wrong or invented values, no failures, and about five times faster. `gemini-3.8-flash` was left out because all 17 practice calls tried failed.

The practice requests were harder. With the final prompt Groq got 38 of 40: it once gave a believable but wrong date, and it followed an instruction hidden in a request. Gemini `3.5-flash-lite` was right in all 35 replies it gave, but 5 of 40 calls failed. Neither mistake can book anything, and the receptionist must check the details before confirming.

Limits:

- No model was trained. The 40 practice requests were only used to improve the prompt, and no request appears in the prompt.
- The final requests are not fully independent. None repeats a practice request, but 5 of 20 share a sentence pattern with one and differ only in details such as the doctor or day. Both sets use the same six doctors and were drafted together by the same AI tool, then reviewed by a person.
- The prompt was improved using Groq's mistakes, which could favour Groq.
- 20 different requests is a small sample, the three runs repeat the same requests, and the calls were made over one evening.
- Waiting for a rate limit was not counted as a failure. Groq's free tier allowed 200,000 tokens a day for this model, about 140 requests at the roughly 1,400 tokens each one uses. After that the assistant says it is unavailable and booking continues by hand.
- 60 of 60 is therefore likely to be optimistic for real requests. New requests written by someone who has not seen the prompt would be a fairer test.

To repeat it, add `GROQ_API_KEY` and `GEMINI_API_KEY` to `backend/.env`, then from `backend/`:

```bash
python -m evals.run_evals --split test --runs 3 --pause 4 groq:openai/gpt-oss-120b gemini:gemini-3.5-flash-lite
```

## Use of AI

- **Claude (claude.ai):** stack selection, scope and design guidance.
- **Claude Code:** planning, documentation and implementation support.
- **Groq and Gemini APIs:** the in-app booking assistant, and the comparison above.

AI mistakes and how they were caught will be summarised here as the project progresses.

## Known limitations

- Single receptionist role and no patient self-booking.
- No doctor leave, blocked time or recurring appointments.
- Messages are recorded, not sent. There are no reminders before appointments, and no billing, Medicare or clinical notes.
- One clinic and one timezone.
- Changing a doctor's hours does not move existing appointments.
- Overlap protection depends on row locks in the booking service. A Postgres exclusion constraint would enforce it in the database itself.
- AI parsing quality depends on the model, and speech recognition can mishear names.
- Rate limits are kept in the server's memory, so they reset when it restarts and would not be shared between several servers.
- There are no database migrations. A changed table needs `python seed.py --reset`, which deletes all data.
