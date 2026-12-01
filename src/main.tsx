import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleOAuthProvider } from '@react-oauth/google';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { GOOGLE_CLIENT_ID, isGoogleAuthConfigured } from './lib/config';
import './index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root was not found in index.html.');
}

createRoot(container).render(
  <StrictMode>
    <AuthProvider>
      {isGoogleAuthConfigured ? (
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
          <App />
        </GoogleOAuthProvider>
      ) : (
        // Without a client ID the provider cannot mount, so the app renders the
        // login page with a configuration error instead of crashing.
        <App />
      )}
    </AuthProvider>
  </StrictMode>,
);
