import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Mail, AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react';
import { authService } from '../services/api';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import {
  extractRetryAfterSeconds,
  formatRetryDuration,
  formatAuthErrorMessage,
} from '../utils/rateLimitHelper';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [rateLimitWait, setRateLimitWait] = useState(0);

  useEffect(() => {
    document.title = 'Forgot Password — TourTravel';
  }, []);

  useEffect(() => {
    if (rateLimitWait <= 0) return undefined;
    const timer = setInterval(() => {
      setRateLimitWait(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitWait]);

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');

    if (!email) {
      setError('Please provide your registered email address.');
      return;
    }

    setLoading(true);
    try {
      await authService.forgotPassword(email);
      setRateLimitWait(0);
      setSubmitted(true);
    } catch (err) {
      const serverRetry = extractRetryAfterSeconds(err);
      if (err.status === 429 && serverRetry > 0) {
        setRateLimitWait(serverRetry);
      }
      setError(formatAuthErrorMessage(err, 'Failed to dispatch password recovery email.'));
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
              CREDENTIAL RECOVERY
            </span>
            <h1 className="text-2xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
              Reset Your Password
            </h1>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans">
              Enter the registered email associated with your account to receive recovery
              instructions.
            </p>
          </div>

          {submitted ? (
            <div className="py-4 space-y-4 font-mono">
              <div className="p-3 bg-[#121212] dark:bg-[#171A18] text-[#63F76B] text-xs font-bold uppercase tracking-wider border border-transparent dark:border-[#3A413B]">
                ✓ RECOVERY INSTRUCTIONS DISPATCHED
              </div>
              <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] font-sans leading-relaxed">
                If an account exists for{' '}
                <strong className="text-[#121212] dark:text-[#F3F4F0]">{email}</strong>, you will
                receive an email shortly with a secure password reset link.
              </p>
              <div className="pt-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase text-[#121212] dark:text-[#63F76B] hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  RETURN TO SIGN IN
                </Link>
              </div>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-6 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-xs flex items-start gap-2">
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
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="email"
                    className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                  >
                    REGISTERED EMAIL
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

                <button
                  type="submit"
                  disabled={loading || rateLimitWait > 0}
                  className="w-full mt-2 py-3 px-4 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border border-[#121212] dark:border-[#63F76B] transition-colors disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
                      <span>DISPATCHING...</span>
                    </>
                  ) : (
                    <>
                      <span>SEND RESET LINK</span>
                      <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                    </>
                  )}
                </button>
              </form>

              <div className="mt-8 pt-6 border-t border-[#DEDED8] dark:border-[#3A413B] text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#63F76B]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  BACK TO SIGN IN
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
