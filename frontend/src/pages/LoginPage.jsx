import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { showToast } from '../components/ui/Toast';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import {
  extractRetryAfterSeconds,
  formatRetryDuration,
  formatAuthErrorMessage,
} from '../utils/rateLimitHelper';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [rateLimitWait, setRateLimitWait] = useState(0);

  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/me';

  useEffect(() => {
    if (rateLimitWait <= 0) return undefined;
    const timer = setInterval(() => {
      setRateLimitWait(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitWait]);

  useEffect(() => {
    document.title = 'Sign In — TourTravel';
    if (user) {
      navigate(redirect, { replace: true });
    }
  }, [user, navigate, redirect]);

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    setUnverifiedEmail('');

    if (!email || !password) {
      setError('Please provide both your email address and password.');
      return;
    }

    setLoading(true);
    try {
      await login(email, password);
      setRateLimitWait(0);
      showToast('success', 'Authentication verified. Welcome back.');
      navigate(redirect, { replace: true });
    } catch (err) {
      if (
        err.status === 403 &&
        (err.data?.isVerified === false || /verification required/i.test(err.message || ''))
      ) {
        setUnverifiedEmail(email.trim().toLowerCase());
        setError(
          'Email verification required. Please verify your email address to access your account.'
        );
      } else {
        const serverRetry = extractRetryAfterSeconds(err);
        if (err.status === 429 && serverRetry > 0) {
          setRateLimitWait(serverRetry);
        }
        setError(formatAuthErrorMessage(err, 'Authentication failed. Please verify credentials.'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[85vh] bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid flex items-center justify-center px-6 py-16 transition-colors duration-200">
      <div className="w-full max-w-md">
        <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-8 md:p-10 shadow-xs transition-colors">
          {/* Header */}
          <div className="mb-8">
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-1">
              TRAVELER AUTHENTICATION
            </span>
            <h1 className="text-2xl md:text-3xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
              Sign In to TourTravel
            </h1>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans">
              Access your upcoming departures, itinerary telemetry, and personal bookings.
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mb-6 p-3.5 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-xs flex flex-col gap-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <div>
                  <span>{error}</span>
                  {rateLimitWait > 0 && (
                    <span className="block mt-1 text-[11px] font-bold">
                      Retry available in {formatRetryDuration(rateLimitWait)}
                    </span>
                  )}
                </div>
              </div>
              {unverifiedEmail && (
                <div className="mt-1 pt-2 border-t border-red-200 dark:border-red-800 flex items-center justify-between">
                  <span className="text-[11px] text-[#6B6B67] dark:text-[#A3A8A2]">
                    Unverified account
                  </span>
                  <Link
                    to={`/signup?email=${encodeURIComponent(unverifiedEmail)}`}
                    className="font-bold underline text-[#121212] dark:text-[#63F76B] hover:opacity-80 transition-opacity"
                  >
                    VERIFY EMAIL NOW ↗
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
              >
                EMAIL ADDRESS
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8E8E8A]" />
                <input
                  id="email"
                  type="email"
                  required
                  placeholder="traveler@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="password"
                  className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] font-bold"
                >
                  PASSWORD
                </label>
                <Link
                  to="/forgot-password"
                  className="font-mono text-[10px] text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#63F76B] underline"
                >
                  FORGOT PASSWORD?
                </Link>
              </div>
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

            <button
              type="submit"
              disabled={loading || rateLimitWait > 0}
              className="w-full mt-2 py-3 px-4 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border border-[#121212] dark:border-[#63F76B] transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
                  <span>VERIFYING...</span>
                </>
              ) : (
                <>
                  <span>SIGN IN</span>
                  <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                </>
              )}
            </button>
          </form>

          {/* Footer */}
          <div className="mt-8 pt-6 border-t border-[#DEDED8] dark:border-[#3A413B] text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
            <span>Need an account? </span>
            <Link
              to={`/signup${redirect !== '/me' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`}
              className="font-bold text-[#121212] dark:text-[#63F76B] underline ml-1"
            >
              CREATE ONE HERE
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
