import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Lock, Eye, EyeOff, AlertCircle, ArrowRight } from 'lucide-react';
import { authService } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { showToast } from '../components/ui/Toast';
import LoadingSpinner from '../components/ui/LoadingSpinner';

export default function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { checkAuth } = useAuth();

  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Set New Password — TourTravel';
  }, []);

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('New password must contain at least 8 characters.');
      return;
    }

    if (password !== passwordConfirm) {
      setError('Passwords do not match. Please verify both fields.');
      return;
    }

    setLoading(true);
    try {
      await authService.resetPassword(token, password, passwordConfirm);
      await checkAuth();
      showToast('success', 'Your password has been successfully reset.');
      navigate('/me', { replace: true });
    } catch (err) {
      setError(err.message || 'Token is invalid or has expired. Please request a new link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[85vh] bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid flex items-center justify-center px-6 py-16 transition-colors duration-200">
      <div className="w-full max-w-md">
        <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-8 md:p-10 shadow-xs transition-colors">
          <div className="mb-8">
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-1">
              CREDENTIAL UPDATE
            </span>
            <h1 className="text-2xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
              Set New Password
            </h1>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans">
              Enter and confirm your new secure password for your TourTravel account.
            </p>
          </div>

          {error && (
            <div className="mb-6 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="password"
                className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
              >
                NEW PASSWORD (MIN 8 CHARS)
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8E8E8A]" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full pl-9 pr-10 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E8E8A] hover:text-[#121212] dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="passwordConfirm"
                className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
              >
                CONFIRM NEW PASSWORD
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8E8E8A]" />
                <input
                  id="passwordConfirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  value={passwordConfirm}
                  onChange={e => setPasswordConfirm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 px-4 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border border-[#121212] dark:border-[#63F76B] transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
                  <span>UPDATING PASSWORD...</span>
                </>
              ) : (
                <>
                  <span>UPDATE PASSWORD</span>
                  <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                </>
              )}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-[#DEDED8] dark:border-[#3A413B] text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
            <Link to="/login" className="font-bold text-[#121212] dark:text-[#63F76B] underline">
              RETURN TO SIGN IN
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
