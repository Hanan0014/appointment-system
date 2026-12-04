# Clinic Appointments

**A booking system for clinic receptionists that never double-books, with an AI assistant that turns "Dr Perera next Tuesday afternoon, 30 minutes" into real free times.**

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-009688?logo=fastapi&logoColor=white)
![React and TypeScript](https://img.shields.io/badge/React-TypeScript-3178C6?logo=typescript&logoColor=white)
![Tests](https://img.shields.io/badge/tests-608%20passing-007f3b)

![The appointments page, with the AI assistant showing what it understood and five free times](docs/screenshots/appointments.png)

Built as a pre-screening assessment for an AI Engineering Intern role. All data is synthetic.

## Contents

- [What it does](#what-it-does)
- [Business value](#business-value)
- [Quick start](#quick-start)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [The AI assistant](#the-ai-assistant)
- [Key decisions](#key-decisions)
- [Security and privacy](#security-and-privacy)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Limitations and next steps](#limitations-and-next-steps)
- [How AI was used to build it](#how-ai-was-used-to-build-it)

## What it does

A receptionist answers the phone, finds a time that suits the patient, and books it. This app makes that quick and safe:

- **No double-booking.** Every booking is checked against the doctor's hours and both the doctor's and the patient's other appointments, even when two receptionists book at the same moment.
- **The day at a glance.** Appointments as cards in time order, with counts and a filter by doctor.
- **Each doctor's week.** A schedule grid like a paper appointment book. Click a free time to book it.
- **Working hours with breaks.** Set each weekday's hours, split a day with a break, and see problems explained before saving.
- **Type or speak a request.** The AI assistant shows what it understood, with the date written in full, and offers real free times. The receptionist always confirms.
- **Patients and doctors told automatically.** Booking, moving or cancelling an appointment writes a message to the patient and the doctor, and new patients and doctors get a welcome.
- **Melbourne time everywhere,** including on daylight saving days, whatever timezone the computer is in.
- **Works without AI.** With no AI key, the assistant is hidden and everything else works.

## Business value

The system protects a clinic's most limited resource, doctors' time. These benefits are expected; they have not been measured in a real clinic.

| Clinic problem | How the system helps | Expected benefit |
|---|---|---|
| Two patients are given the same time | Doctor and patient clashes are refused, even at the same moment | Fewer complaints and less rearranging |
| Patients wait while staff search for a time | Free times appear at once, per doctor or per specialty | Shorter booking calls |
| Cancelled times stay empty | A cancelled time is free again straight away | More chances to fill it |
| Patients and doctors miss changes | A message is written for every booking, move and cancellation | Fewer surprises on the day |
| Bookings outside a doctor's hours | Hours, including breaks, are checked every time | Less disruption for doctors |

Reliable booking provides most of the value. The assistant makes spoken-style requests faster to enter, and the normal form is always there. A clinic could measure success by time per booking, share of slots filled, cancelled slots rebooked, double-bookings (target zero), and how often staff correct the assistant.

**What it doesn't do yet:** reduce no-shows or bring in new patients on its own. SMS reminders, a waiting list for cancelled times, patient self-booking after hours, reports, and links to existing practice software would help a clinic grow.

## Quick start

You need Git, Python 3.12 or newer and Node.js 20.19 or newer, on macOS or Linux. On Windows, use WSL. No database install is needed.

```bash
git clone https://github.com/Hanan0014/appointment-system.git
cd appointment-system
./run.sh
```

Open http://localhost:5173 and sign in:

| Email | Password | Role |
|---|---|---|
| `reception@clinic.test` | `demo1234` | Receptionist |

`run.sh` checks your Python and Node versions, installs the packages, creates `backend/.env`, adds demo data with four doctors, ten patients and three weeks of appointments, then starts the backend and frontend. The first run takes a few minutes. Press Ctrl+C to stop. Running it again skips what is already done.

- **AI assistant and voice input (optional):** add a free [Groq](https://console.groq.com/keys) key as `GROQ_API_KEY` in `backend/.env`, then run the script again.
- **Other ports:** `BACKEND_PORT=8001 FRONTEND_PORT=5174 ./run.sh`
- **Fresh demo data:** `cd backend && .venv/bin/python seed.py --reset`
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

Settings, all optional locally:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Database, SQLite by default. Postgres also works |
| `JWT_SECRET` | Signs login tokens. Required, 32 bytes or more, when `APP_ENV=prod` |
| `APP_ENV` | `dev` or `prod` |
| `FRONTEND_ORIGIN` | The frontend's address, for browser access rules |
| `GROQ_API_KEY` | Turns on the AI assistant and voice input |
| `LLM_MODEL` | Another Groq model, optional |
| `VITE_API_URL` | The backend's address, for the frontend |

</details>

## Screenshots

| | |
|---|---|
| ![Booking form with numbered steps and the date written in full](docs/screenshots/booking.png) | ![A doctor's week as a schedule grid](docs/screenshots/doctor-schedule.png) |
| **Booking:** numbered steps, real free times only | **A doctor's week:** click a free time to book |
| ![Weekly working hours with a break](docs/screenshots/working-hours.png) | ![Automatic messages to the patient and doctor](docs/screenshots/messages.png) |
| **Working hours:** breaks and problems shown before saving | **Messages:** written automatically for every change |
| ![Doctors with specialty, contact details and hours](docs/screenshots/doctors.png) | ![Patients in a full-width table](docs/screenshots/patients.png) |
| **Doctors:** specialty, contact details and hours | **Patients:** search by name or phone |

## How it works

```mermaid
flowchart LR
    R[Receptionist] --> UI[React frontend]
    UI -->|JSON with a sign-in token| API[FastAPI]
    API --> B[Booking service]
    API --> AI[AI assistant]
    API --> M[Messages]
    AI -->|request text, date, doctor list| LLM[Language model on Groq]
    AI -->|checked fields| B
    B --> DB[(Database)]
    M --> DB
```

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic 2 |
| Database | SQLite locally, Postgres for a shared server |
| AI | `openai/gpt-oss-120b` for requests and `whisper-large-v3-turbo` for speech, both on Groq |
| Tests | pytest, Vitest and Playwright |

**All booking rules live in one place,** `backend/app/services/booking.py`. The forms, the schedule grid and the AI assistant all go through it:

1. The doctor must be active.
2. The length must be 15, 30, 45 or 60 minutes, starting on the quarter hour.
3. It cannot start in the past.
4. It must fit inside one of the doctor's working blocks that day.
5. It cannot overlap another appointment of the same doctor, or of the same patient.

Two appointments overlap when `existing.start < new.end and existing.end > new.start`, so 9:00 to 9:30 and 9:30 to 10:00 can both be booked. Rescheduling runs the same rules. A broken rule returns a clear message, such as "The doctor already has an appointment at this time."

**Simultaneous bookings.** Checking and then saving is not enough, because two requests can pass the check together. The service locks the doctor and patient rows while it checks and saves, and a unique index blocks two active appointments with the same start. On a real Postgres database, 8 requests sent at once for one time gave 1 booking and 7 clear refusals. SQLite has no row locks, so locally only identical start times are fully protected.

**Time.** Working hours are stored as Melbourne clock times and appointments in UTC. Conversions are done per date, so daylight saving days have 23 or 25 hours and still work. The API always sends times ending in `Z`, and the screen always shows Melbourne time.

**Messages.** When a receptionist books, moves or cancels an appointment, the patient gets an SMS and the doctor an email, or an SMS if they have no email. New patients and doctors get a welcome. In this demo, messages are recorded on the Messages page but not sent, because every phone number and email is invented. A real SMS or email service would be one extra step in `backend/app/services/messages.py`.

## The AI assistant

1. The receptionist types or says a request.
2. The model turns it into fields: doctor or specialty, date, part of day, length, patient search text and description.
3. Code checks every field and finds real free times with the booking service.
4. The screen shows what was understood and up to five free times.
5. The receptionist picks a time and the patient, and books through the normal form.

**The model only turns text into data. Code makes every decision.** It has no tools, cannot read or change records, and never sees patient records. Its answer is treated like any untrusted input.

| Guardrail | How |
|---|---|
| Least data | Only the request, today's calendar and the active doctors' names and specialties are sent |
| Strict output | A strict JSON schema, checked again in code; unknown fields refused |
| Checked values | Real active doctors only, dates from today to a year ahead, allowed lengths only |
| Prompt injection | The request is treated as data, and the model has nothing dangerous it could do |
| Human check | Full dates on screen, patient picked by hand, normal booking rules apply |
| Limits | Sign-in required, 500 characters, 10 requests a minute per person and 100 a day |
| Failure | If the model is down, the form still works |

How the model was chosen, which data it may see, prompt injection, and when to use retrieval (RAG) or fine-tuning for clinic rules are explained in **[AI design and safety](docs/ai-design.md)**.

## Key decisions

| Decision | Why | Trade-off |
|---|---|---|
| Booking rules in one service | One place to test and trust; the AI cannot bypass it | Every feature must go through it |
| The model only parses text | A wrong answer cannot book or leak anything | The receptionist must confirm each booking |
| Choose the model by measuring | 60 synthetic requests compared Groq and Gemini on errors, accuracy, speed and cost | A small sample; see the limits below |
| For real patient data, a model under a business agreement with Australian processing | Health data needs no training on it, little or no retention, and a signed data agreement | A closed model in an Australian region, or a self-hosted open model; the demo's free tier is not suitable |
| Clinic facts added to each request now, RAG later | Doctors and dates change, so they come from the database every time | Many clinic rules would need retrieval; fine-tuning only for stable, repeated mistakes |
| Run locally with one script, not deployed | Reviewers need nothing but Python and Node, and no keys leave the computer | No live link |
| One receptionist role, nothing deleted | Matches the scope; cancelling keeps history | No manager or doctor accounts |
| Messages recorded, not sent | All contact details are invented and real patient data is not allowed | Connecting a real service is still to do |
| Store UTC, show Melbourne time | Correct across daylight saving and any computer's timezone | One clinic timezone only |

## Security and privacy

- Passwords are hashed with bcrypt, and sign-in tokens expire after 8 hours.
- Sign-in locks for 15 minutes after 5 failed attempts for the same email and address.
- Every page and API route needs a sign-in; a test checks that every route does.
- Each appointment records who booked it and who changed it last. Nothing can be deleted; cancelling keeps the record.
- API replies tell browsers not to guess file types, not to show the app inside other sites, and not to store replies.
- Secrets come from `backend/.env`, which is never committed. Production refuses to start without a strong secret.
- Error replies never repeat what was typed, so a password is never echoed back. Startup errors never print settings.
- No stored patient record is sent to an AI service. A typed request may contain a name, so use invented names only.

## Testing

```bash
cd backend && .venv/bin/pytest          # 411 tests
cd frontend && npm test                 # 34 unit tests
cd frontend && npm run test:e2e         # 163 browser tests, needs Google Chrome
```

- **Booking rules:** exact boundaries, back-to-back times, split shifts, the past, every status change, and simultaneous bookings.
- **Time:** Melbourne summer, winter and both daylight saving days, run from other timezones.
- **API and security:** sign-in, validation, conflicts, rate limits, headers and who changed what.
- **AI:** every guardrail with a fake model, plus the model comparison below.
- **Browser:** every page, error message and broken connection in Chrome, with its own database, a fixed clock, a fake model and a fake microphone. A recorder fails the run if any enabled button, link or field on screen was never used: 119 of 119 were used.

The tests were also checked by breaking the code on purpose. Each break made a test fail, or a missing test was added.

### Comparing AI models

60 synthetic requests with expected answers: 40 were used to improve the prompt, and 20 were held back and run 3 times on each model.

| Held-back test, 60 calls each | Groq `gpt-oss-120b` | Gemini `3.5-flash-lite` |
|---|---|---|
| Fully correct | **60 of 60** | 57 of 60 |
| Wrong doctor or date | 0 | 0 |
| Invented a value | **0** | 2 |
| Call failed | **0** | 1 |
| Median time | **1.2 s** | 6.1 s |
| Cost per 1,000 requests, estimated | $0.58 | **$0.47** |

These results are likely optimistic for real requests. The sets were drafted together, 5 of the 20 held-back requests share a sentence pattern with practice ones, the prompt was tuned on Groq's mistakes, and the sample is small. With the final prompt, Groq got 38 of 40 practice requests: once it gave a believable but wrong date, and once it followed an instruction hidden in a request. Neither could book anything. No model was trained; the practice requests only shaped the prompt.

To repeat it, add `GROQ_API_KEY` and `GEMINI_API_KEY` to `backend/.env`, then from `backend/`:

```bash
.venv/bin/python -m evals.run_evals --split test --runs 3 --pause 4 groq:openai/gpt-oss-120b gemini:gemini-3.5-flash-lite
```

## Project structure

```text
run.sh                  start everything with one command
backend/
  app/
    services/           booking rules and messages
    routers/            API endpoints
    ai/                 the model interface, prompt and checks
    models.py           database tables
    schemas.py          request and reply shapes, and their checks
    clock.py            Melbourne and UTC conversion
    limits.py           rate limits
    security.py         passwords and sign-in tokens
  tests/                backend tests
  evals/                AI evaluation set and runner
  seed.py               synthetic demo data
frontend/
  src/
    pages/              Appointments, Doctors, a doctor's schedule, Patients, Messages, Sign in
    components/         booking form, schedule grid, assistant, voice button and more
    api.ts              API client
    time.ts             Melbourne time on screen
  e2e/                  browser tests
docs/
  ai-design.md          AI design and safety
  screenshots/
```

## Limitations and next steps

**Limitations**

- One receptionist role, one clinic and one timezone. No patient self-booking, doctor leave or recurring appointments.
- Messages are recorded, not sent. There are no reminders before appointments, and no billing or clinical notes.
- Changing a doctor's hours does not move existing appointments.
- On SQLite, only identical start times are fully protected from simultaneous bookings. Postgres is fully protected.
- The model can still give a believable but wrong date, so the receptionist must check. Speech recognition can mishear names.
- Groq's free tier allows about 140 assistant requests a day; after that, booking continues by hand.
- Rate limits are kept in memory, so they reset when the server restarts.
- There are no database migrations. A changed table needs `seed.py --reset`, which deletes all data.

**Next steps**

- Send real SMS and email reminders, which could also reduce missed appointments.
- Move the AI to a provider under a business agreement with Australian processing before any real patient data is used.
- Remove names from requests before they reach the model.
- Add retrieval (RAG) for clinic rules once there are more than a few.
- Test the assistant on requests written by people who have not seen the prompt.
- Add a waiting list, reports and manager accounts.

## How AI was used to build it

- **Claude (claude.ai)** helped choose the stack and scope, and write the design.
- **Claude Code** helped plan, write tests first, build each part and review it. Every change was read, tested and committed in small steps. AI mistakes were logged as they were found, for example a plan whose tests would start failing after a fixed date, tests that passed without the code they were meant to check, and a confirmation message that blocked clicks.
- **Groq** runs the in-app assistant and speech recognition. **Gemini** was compared and not chosen.
