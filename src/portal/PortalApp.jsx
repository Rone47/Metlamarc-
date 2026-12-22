import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import PortalLogin from './pages/PortalLogin'
import AdminDashboard from './pages/admin/AdminDashboard'
import ClientPortal from './pages/ClientPortal'
import InvoicePrintPage from './pages/InvoicePrintPage'
import QuotePrintPage from './pages/QuotePrintPage'
import ReceiptPage from './pages/ReceiptPage'
import './base.css'

// The existing client/admin portal, unchanged in behaviour, mounted under
// /portal. Old URLs (/admin, /client, /invoices/:id, /quotes/:id) are
// redirected here by render.yaml.
function PortalApp() {
  return (
    <BrowserRouter basename="/portal">
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<PortalLogin />} />
          <Route
            path="/admin"
            element={
              <ProtectedRoute role="admin">
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/client"
            element={
              <ProtectedRoute role="client">
                <ClientPortal />
              </ProtectedRoute>
            }
          />
          <Route path="/invoices/:invoiceId" element={<InvoicePrintPage />} />
          <Route path="/quotes/:quoteId" element={<QuotePrintPage />} />
          <Route path="/receipts/:invoiceId" element={<ReceiptPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default PortalApp
