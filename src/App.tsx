import { Dashboard } from './components/Dashboard';
import { LoginPage } from './components/LoginPage';
import { useAuth } from './hooks/useAuth';

export default function App() {
  const { status } = useAuth();
  return status === 'authenticated' ? <Dashboard /> : <LoginPage />;
}
