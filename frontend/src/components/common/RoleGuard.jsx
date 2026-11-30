import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export default function RoleGuard({ role, children }) {
  const { loading, token, user } = useAuth()
  const location = useLocation()

  if (loading) return <main className="p-6 text-sm text-slate-700" role="status">Verifying access…</main>
  if (!token || !user) return <Navigate to="/login" replace state={{ from: location }} />
  if (user.role !== role) {
    return <Navigate to={user.role === 'admin' ? '/admin/dashboard' : '/student/dashboard'} replace />
  }
  return children
}
