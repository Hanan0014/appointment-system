import { Navigate, Route, Routes } from 'react-router'
import { RequireAuth } from './auth'
import Layout from './components/Layout'
import Login from './pages/Login'
import { formatClinicDate } from './time'

// Replaced by the real pages in the next steps.
function Placeholder({ title }: { title: string }) {
  return (
    <>
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-1 text-slate-600">
        Today at the clinic: {formatClinicDate(new Date().toISOString())}
      </p>
      <p className="mt-4 text-sm text-slate-600">This page is not built yet.</p>
    </>
  )
}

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
        <Route index element={<Placeholder title="Appointments" />} />
        <Route path="doctors" element={<Placeholder title="Doctors" />} />
        <Route path="patients" element={<Placeholder title="Patients" />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
