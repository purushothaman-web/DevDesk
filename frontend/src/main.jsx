import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import { Toaster } from 'react-hot-toast'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3500,
            style: {
              background: 'var(--color-surface)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
              fontSize: '0.875rem',
              boxShadow: 'var(--shadow-sm)',
            },
            success: { iconTheme: { primary: '#0c633e', secondary: '#ffffff' } },
            error:   { iconTheme: { primary: '#9e1c2c', secondary: '#ffffff' } },
          }}
        />
        <App />
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
)

