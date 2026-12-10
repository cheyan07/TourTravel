import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { showToast } from '../components/ui/Toast';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import {
  extractRetryAfterSeconds,
  formatRetryDuration,
  formatAuthErrorMessage,
} from '../utils/rateLimitHelper';

export default function SignupPage() {
  const [step, setStep] = useState(1); // 1 = Registration details, 2 = OTP & password
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  // Cooldown starts at 0 and only syncs to actual backend responses (never fabricated across page reloads)
  const [cooldown, setCooldown] = useState(0);
  const [rateLimitWait, setRateLimitWait] = useState(0);

  const otpInputsRef = useRef([]);
  const { requestOtp, completeSignup, resendOtp, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/me';

  // Server-synced countdown timers for OTP resend cooldown and 429 retry windows
  useEffect(() => {
    if (cooldown <= 0 && rateLimitWait <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown(prev => (prev > 0 ? prev - 1 : 0));
      setRateLimitWait(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown, rateLimitWait]);

  // Handle redirect if already logged in or query params for email pre-fill
  useEffect(() => {
    document.title = step === 1 ? 'Create Account — TourTravel' : 'Verify Email OTP — TourTravel';

    if (user) {
      navigate(redirect, { replace: true });
    }

    const queryEmail = searchParams.get('email');
    if (queryEmail && !email) {
      setEmail(queryEmail);
    }
  }, [user, navigate, redirect, step, searchParams, email]);

  // STEP 1: Request 6-digit OTP
  const handleRequestOtp = async e => {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!cleanName) {
      setError('Please provide your full name.');
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await requestOtp(cleanName, cleanEmail);
      showToast('success', res.message || 'Verification code sent to your email.');
      setStep(2);
      setRateLimitWait(0);
      setCooldown(
        typeof res?.data?.cooldownSeconds === 'number' && res.data.cooldownSeconds > 0
          ? res.data.cooldownSeconds
          : 0
      );
      setOtp(['', '', '', '', '', '']);
      setTimeout(() => {
        otpInputsRef.current[0]?.focus();
      }, 100);
    } catch (err) {
      const rawMsg = err?.message || 'Failed to request verification code.';
      const serverRetry = extractRetryAfterSeconds(err);
      if (err?.status === 429 && serverRetry > 0) {
        setRateLimitWait(serverRetry);
      }
      if (
        /duplicate/i.test(rawMsg) ||
        /11000/i.test(rawMsg) ||
        /already exists/i.test(rawMsg) ||
        /user exists/i.test(rawMsg)
      ) {
        setError('User already exists.');
      } else {
        setError(formatAuthErrorMessage(err, rawMsg));
      }
    } finally {
      setLoading(false);
    }
  };

  // STEP 2: Handle OTP input typing, paste, and navigation
  const handleOtpChange = (index, value) => {
    // Only accept numeric digit
    const digit = value.replace(/\D/g, '').slice(-1);
    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);

    // Auto-advance to next input if digit entered
    if (digit && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = e => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').trim();
    const digitsOnly = pastedData.replace(/\D/g, '').slice(0, 6);

    if (digitsOnly.length > 0) {
      const newOtp = [...otp];
      for (let i = 0; i < 6; i++) {
        newOtp[i] = digitsOnly[i] || '';
      }
      setOtp(newOtp);

      const nextFocus = Math.min(digitsOnly.length, 5);
      otpInputsRef.current[nextFocus]?.focus();
    }
  };

  // STEP 2: Resend OTP
  const handleResendOtp = async () => {
    if (cooldown > 0 || resending) return;
    setError('');
    setResending(true);

    try {
      const res = await resendOtp(email.trim().toLowerCase());
      showToast('success', res.message || 'A new verification code has been dispatched.');
      setRateLimitWait(0);
      setCooldown(
        typeof res?.data?.cooldownSeconds === 'number' && res.data.cooldownSeconds > 0
          ? res.data.cooldownSeconds
          : 0
      );
      setOtp(['', '', '', '', '', '']);
      otpInputsRef.current[0]?.focus();
    } catch (err) {
      const serverRetry = extractRetryAfterSeconds(err);
      if (err?.status === 429 && serverRetry > 0) {
        setCooldown(serverRetry);
      }
      setError(formatAuthErrorMessage(err, 'Failed to resend verification code.'));
    } finally {
      setResending(false);
    }
  };

  // STEP 2: Verify OTP and Complete Account Registration
  const handleCompleteRegistration = async e => {
    e.preventDefault();
    setError('');

    const fullOtp = otp.join('').trim();
    if (fullOtp.length !== 6) {
      setError('Please enter all 6 digits of your verification code.');
      return;
    }

    if (password.length < 8) {
      setError('Password must contain at least 8 characters.');
      return;
    }

    if (password !== passwordConfirm) {
      setError('Passwords do not match. Please verify both fields.');
      return;
    }

    setLoading(true);
    try {
      await completeSignup(
        email.trim().toLowerCase(),
        fullOtp,
        name.trim(),
        password,
        passwordConfirm
      );
      showToast('success', 'Account verified and created successfully! Welcome to TourTravel.');
      navigate(redirect, { replace: true });
    } catch (err) {
      const rawMsg = err?.message || 'Verification failed. Please try again.';
      const serverRetry = extractRetryAfterSeconds(err);
      if (err?.status === 429 && serverRetry > 0) {
        setRateLimitWait(serverRetry);
      }
      if (
        /duplicate/i.test(rawMsg) ||
        /11000/i.test(rawMsg) ||
        /already exists/i.test(rawMsg) ||
        /user exists/i.test(rawMsg)
      ) {
        setError('User already exists.');
      } else {
        setError(formatAuthErrorMessage(err, rawMsg));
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
              {step === 1
                ? 'STEP 01 // TRAVELER CREDENTIALS'
                : 'STEP 02 // EMAIL VERIFICATION & PASSWORD'}
            </span>
            <h1 className="text-2xl md:text-3xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
              {step === 1 ? 'Create an Account' : 'Verify Your Email'}
            </h1>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans">
              {step === 1
                ? 'Join TourTravel to reserve departures, save itineraries, and connect with lead guides.'
                : 'Enter the 6-digit verification code sent to your email and establish your secure password.'}
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mb-6 p-3.5 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-xs flex items-start gap-2.5">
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

          {/* STEP 1: Name and Email form */}
          {step === 1 && (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label
                  htmlFor="name"
                  className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                >
                  FULL NAME
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8E8E8A]" />
                  <input
                    id="name"
                    type="text"
                    required
                    placeholder="Alex Morgan"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                  />
                </div>
              </div>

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
                    placeholder="alex@example.com"
                    value={email}
                    onChange={e => {
                      setEmail(e.target.value);
                      if (rateLimitWait > 0) setRateLimitWait(0);
                    }}
                    className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                  />
                </div>
              </div>

              <div className="p-3 bg-[#F3F4F0] dark:bg-[#1C201D] border border-[#E5E7EB] dark:border-[#2D332E] text-[11px] font-mono text-[#6B6B67] dark:text-[#8C938D] flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#63F76B] flex-shrink-0 mt-0.5" />
                <span>
                  We will send a 6-digit OTP code to verify ownership before creating your account.
                </span>
              </div>

              <button
                type="submit"
                disabled={loading || rateLimitWait > 0}
                className="w-full mt-2 py-3 px-4 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border border-[#121212] dark:border-[#63F76B] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
                    <span>SENDING VERIFICATION CODE...</span>
                  </>
                ) : (
                  <>
                    <span>SEND VERIFICATION CODE</span>
                    <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* STEP 2: OTP Entry & Password Selection */}
          {step === 2 && (
            <form onSubmit={handleCompleteRegistration} className="space-y-5">
              {/* Recipient verification banner */}
              <div className="p-3 bg-[#F3F4F0] dark:bg-[#1C201D] border border-[#DEDED8] dark:border-[#3A413B] flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-[#63F76B] flex-shrink-0" />
                  <span className="font-mono text-xs text-[#121212] dark:text-[#F3F4F0] truncate">
                    {email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setError('');
                    setRateLimitWait(0);
                  }}
                  className="font-mono text-[10px] text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-white underline cursor-pointer uppercase tracking-wider ml-2 flex-shrink-0"
                >
                  Change
                </button>
              </div>

              {/* 6-Digit OTP Input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] font-bold">
                    6-DIGIT VERIFICATION CODE
                  </label>
                  <span className="font-mono text-[10px] text-[#8C938D]">10-MIN EXPIRY</span>
                </div>

                <div className="grid grid-cols-6 gap-2" onPaste={handleOtpPaste}>
                  {otp.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={el => (otpInputsRef.current[idx] = el)}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={1}
                      value={digit}
                      onChange={e => handleOtpChange(idx, e.target.value)}
                      onKeyDown={e => handleOtpKeyDown(idx, e)}
                      className="w-full h-12 text-center font-mono font-bold text-lg md:text-xl border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#63F76B] focus:border-[#121212] dark:focus:border-[#63F76B] focus:bg-white dark:focus:bg-[#202421] focus:outline-none transition-colors"
                    />
                  ))}
                </div>

                {/* Resend Cooldown Countdown */}
                <div className="mt-2.5 flex items-center justify-between text-xs font-mono">
                  <span className="text-[#8E8E8A] text-[11px]">Didn't receive the code?</span>
                  <button
                    type="button"
                    disabled={resending || cooldown > 0}
                    onClick={handleResendOtp}
                    className="text-[#121212] dark:text-[#63F76B] hover:underline font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline"
                  >
                    <RotateCcw className={`w-3 h-3 ${resending ? 'animate-spin' : ''}`} />
                    <span>
                      {resending
                        ? 'Sending...'
                        : cooldown > 0
                          ? `RESEND IN ${formatRetryDuration(cooldown)}`
                          : 'RESEND CODE'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                >
                  SET ACCOUNT PASSWORD (MIN 8 CHARS)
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

              {/* Confirm Password */}
              <div>
                <label
                  htmlFor="passwordConfirm"
                  className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                >
                  CONFIRM PASSWORD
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
                    className="w-full pl-9 pr-10 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                  />
                </div>
              </div>

              {/* Submit & Verify */}
              <button
                type="submit"
                disabled={loading || rateLimitWait > 0 || otp.join('').length !== 6}
                className="w-full mt-2 py-3 px-4 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border border-[#121212] dark:border-[#63F76B] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
                    <span>VERIFYING & CREATING ACCOUNT...</span>
                  </>
                ) : (
                  <>
                    <span>VERIFY & CREATE ACCOUNT</span>
                    <CheckCircle2 className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Footer */}
          <div className="mt-8 pt-6 border-t border-[#DEDED8] dark:border-[#3A413B] text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
            <span>Already registered? </span>
            <Link
              to={`/login${redirect !== '/me' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`}
              className="font-bold text-[#121212] dark:text-[#63F76B] underline ml-1"
            >
              SIGN IN HERE
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
