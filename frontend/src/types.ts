// Shapes of the API responses. Times are ISO UTC strings ending in Z.

export type Doctor = {
  id: number
  name: string
  specialty: string
  active: boolean
  email: string | null
  phone: string | null
}

export type Patient = {
  id: number
  full_name: string
  phone: string
  date_of_birth: string
  email: string | null
}

export type Appointment = {
  id: number
  doctor_id: number
  doctor_name: string
  patient_id: number
  patient_name: string
  start_at: string
  end_at: string
  reason: string
  status: 'booked' | 'cancelled' | 'completed'
  booked_by: string | null
  changed_by: string | null
}

export type HoursBlock = { weekday: number; start_time: string; end_time: string }

export type Intent = {
  doctor_id: number | null
  specialty: string | null
  date_from: string | null
  date_to: string | null
  part_of_day: 'morning' | 'afternoon' | 'any' | null
  duration_min: number | null
  patient_query: string | null
  reason: string | null
}

export type AssistantSlot = { doctor_id: number; doctor_name: string; start_at: string }

export type AssistantResult = {
  intent: Intent
  missing: string[]
  slots: AssistantSlot[]
  message: string
}

export type Message = {
  id: number
  created_at: string
  event: 'booked' | 'rescheduled' | 'cancelled' | 'welcome'
  recipient_type: 'patient' | 'doctor'
  recipient_name: string
  channel: 'sms' | 'email' | null
  address: string | null
  body: string
  /** "demo" is recorded but not sent. "no_contact" means the doctor has no email or phone. */
  status: 'demo' | 'no_contact' | 'sent'
  appointment_id: number | null
  sent_by: string | null
}
