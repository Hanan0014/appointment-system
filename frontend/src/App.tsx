import { Navigate, Route, Routes } from 'react-router'
import { RequireAuth } from './auth'
import Layout from './components/Layout'
import DayView from './pages/DayView'
import Doctors from './pages/Doctors'
import DoctorSchedule from './pages/DoctorSchedule'
import Login from './pages/Login'
import Messages from './pages/Messages'
import Patients from './pages/Patients'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<DayView />} />
        <Route path="doctors" element={<Doctors />} />
        <Route path="doctors/:doctorId" element={<DoctorSchedule />} />
        <Route path="patients" element={<Patients />} />
        <Route path="messages" element={<Messages />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
