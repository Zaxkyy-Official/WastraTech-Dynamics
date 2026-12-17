import { useAuth } from '../hooks/useAuth';
import { ChangePasswordDialog } from './ChangePasswordDialog';

/**
 * ENV-03/UC-A02: akun dengan sandi awal tidak boleh memakai fitur bisnis.
 * Modal ini memblokir aplikasi sampai sandi diganti; satu-satunya jalan keluar adalah logout.
 */
export function ChangePasswordGate() {
  const { mustChangePassword, logout } = useAuth();

  if (!mustChangePassword) return null;

  return <ChangePasswordDialog isOpen forced onClose={() => void logout()} />;
}
