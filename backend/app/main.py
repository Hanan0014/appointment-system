from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from app import models  # noqa: F401  (registers the tables on Base)
from app.config import settings
from app.db import Base, engine
from app.routers import appointments, assistant, auth, doctors, messages, patients
from app.services.booking import BookingError, NotFoundError


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Appointment Management System", lifespan=lifespan)

allowed_origins = ["http://localhost:5173"]
if settings.frontend_origin:
    allowed_origins.append(settings.frontend_origin)

@app.middleware("http")
async def security_headers(request: Request, call_next) -> Response:
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"  # no guessing file types
    response.headers["X-Frame-Options"] = "DENY"  # cannot be shown inside another site
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"  # replies may hold patient details
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(doctors.router)
app.include_router(patients.router)
app.include_router(appointments.router)
app.include_router(assistant.router)
app.include_router(messages.router)


@app.exception_handler(RequestValidationError)
def validation_error(_request: Request, error: RequestValidationError) -> JSONResponse:
    """Like FastAPI's 422, but without repeating the input, which may be a password."""
    detail = [{key: item[key] for key in ("loc", "msg", "type")} for item in error.errors()]
    return JSONResponse({"detail": detail}, status_code=422)


@app.exception_handler(BookingError)
def booking_error(_request: Request, error: BookingError) -> JSONResponse:
    return JSONResponse({"detail": error.message}, status_code=409)


@app.exception_handler(NotFoundError)
def not_found_error(_request: Request, error: NotFoundError) -> JSONResponse:
    return JSONResponse({"detail": error.message}, status_code=404)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
