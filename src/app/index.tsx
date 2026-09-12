import { Redirect } from 'expo-router';
import { useAuth } from '@/hooks/use-auth';
export default function LaunchScreen() {
  const { isAuthenticated } = useAuth();
  return <Redirect href={isAuthenticated ? '/chats' : '/login'} />;
}
