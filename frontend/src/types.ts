// Shapes of the API responses. Times are ISO UTC strings ending in Z.

export type Doctor = { id: number; name: string; specialty: string; active: boolean }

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
}
