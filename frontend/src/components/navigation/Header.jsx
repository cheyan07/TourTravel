import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Menu, X, User, Sun, Moon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { getUserImageUrl, handleImageError } from '../../utils/imageHelper';

export default function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    try {
      await logout();
      setMobileOpen(false);
      navigate('/');
    } catch (err) {
      console.error('Logout failed:', err);
    }
  };

  const isActive = path => {
    if (path === '/' && location.pathname === '/') return true;
    if (path !== '/' && location.pathname.startsWith(path)) return true;
    return false;
  };

  return (
    <header className="sticky top-0 z-50 bg-white dark:bg-[#171A18] border-b border-[#DEDED8] dark:border-[#3A413B] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-6 h-[72px] flex items-center justify-between">
        {/* Brand Wordmark */}
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xs bg-white border border-[#DEDED8] dark:border-[#3A413B] overflow-hidden flex items-center justify-center group-hover:border-[#121212] dark:group-hover:border-[#63F76B] transition-colors shadow-2xs">
              <img src="/logo.jpg" alt="TourTravel Logo" className="w-full h-full object-cover" />
            </div>
            <div className="flex flex-col">
              <span className="font-extrabold tracking-tight text-base uppercase text-[#121212] dark:text-[#F3F4F0] leading-none transition-colors">
                TOURTRAVEL
              </span>
              <span className="font-mono text-[9px] text-[#6B6B67] dark:text-[#8C938D] tracking-widest uppercase mt-0.5 transition-colors">
                EXPLORE · DISCOVER
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-1 border-l border-[#DEDED8] dark:border-[#3A413B] pl-8 transition-colors">
            <Link
              to="/"
              className={`px-3 py-1.5 text-xs font-mono tracking-wider uppercase transition-colors relative ${
                isActive('/') && location.pathname === '/'
                  ? 'text-[#121212] dark:text-[#F3F4F0] font-bold'
                  : 'text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-[#F3F4F0]'
              }`}
            >
              HOME
              {isActive('/') && location.pathname === '/' && (
                <span className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#63F76B]" />
              )}
            </Link>
            <Link
              to="/tours"
              className={`px-3 py-1.5 text-xs font-mono tracking-wider uppercase transition-colors relative ${
                isActive('/tours') || location.pathname.startsWith('/tour/')
                  ? 'text-[#121212] dark:text-[#F3F4F0] font-bold'
                  : 'text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-[#F3F4F0]'
              }`}
            >
              EXPLORE TOURS
              {(isActive('/tours') || location.pathname.startsWith('/tour/')) && (
                <span className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#63F76B]" />
              )}
            </Link>
            {user && (
              <Link
                to="/my-tours"
                className={`px-3 py-1.5 text-xs font-mono tracking-wider uppercase transition-colors relative ${
                  isActive('/my-tours')
                    ? 'text-[#121212] dark:text-[#F3F4F0] font-bold'
                    : 'text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-[#F3F4F0]'
                }`}
              >
                MY TRIPS
                {isActive('/my-tours') && (
                  <span className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#63F76B]" />
                )}
              </Link>
            )}
          </nav>
        </div>

        {/* Desktop Controls (Theme Toggle + Auth) */}
        <div className="hidden md:flex items-center gap-3">
          {/* Theme Toggle Button */}
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F8F8F5] dark:hover:bg-[#202421] hover:border-[#121212] dark:hover:border-[#63F76B] transition-colors focus:outline-none focus:ring-1 focus:ring-[#63F76B]"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[#63F76B]" />
            ) : (
              <Moon className="w-4 h-4 text-[#121212]" />
            )}
          </button>

          {user ? (
            <div className="flex items-center gap-3">
              <Link
                to="/me"
                className="flex items-center gap-2.5 px-3 py-1.5 border border-[#DEDED8] dark:border-[#3A413B] hover:border-[#121212] dark:hover:border-[#63F76B] transition-colors bg-[#FAFAF8] dark:bg-[#202421]"
              >
                <img
                  src={getUserImageUrl(user.photo, { width: 100, height: 100 })}
                  alt={user.name || 'User'}
                  className="w-6 h-6 object-cover border border-[#DEDED8] dark:border-[#3A413B]"
                  onError={e => handleImageError(e, 'avatar')}
                />
                <span className="text-xs font-mono font-semibold text-[#121212] dark:text-[#F3F4F0]">
                  {user.name?.split(' ')[0]}
                </span>
                <span className="w-1.5 h-1.5 bg-[#63F76B]" />
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-1.5 text-xs font-mono uppercase tracking-wider text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-[#F3F4F0] hover:bg-[#F4F4F0] dark:hover:bg-[#202421] border border-transparent transition-colors"
                title="Log Out"
              >
                LOGOUT
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <Link
                to="/login"
                className="px-4 py-2 text-xs font-mono uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0] hover:text-[#6B6B67] dark:hover:text-[#63F76B] transition-colors"
              >
                SIGN IN
              </Link>
              <Link
                to="/signup"
                className="px-4 py-2 text-xs font-mono font-bold uppercase tracking-wider bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] border border-[#121212] dark:border-[#63F76B] transition-colors"
              >
                GET STARTED
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Controls (Theme Toggle + Menu Button) */}
        <div className="md:hidden flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F8F8F5] dark:hover:bg-[#202421]"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[#63F76B]" />
            ) : (
              <Moon className="w-4 h-4 text-[#121212]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F8F8F5] dark:hover:bg-[#202421]"
            aria-label="Toggle Navigation"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#171A18] px-6 py-4 space-y-3 transition-colors">
          <nav className="flex flex-col space-y-1">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="py-2 text-xs font-mono uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0]"
            >
              HOME
            </Link>
            <Link
              to="/tours"
              onClick={() => setMobileOpen(false)}
              className="py-2 text-xs font-mono uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0]"
            >
              EXPLORE TOURS
            </Link>
            {user && (
              <Link
                to="/my-tours"
                onClick={() => setMobileOpen(false)}
                className="py-2 text-xs font-mono uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0]"
              >
                MY TRIPS
              </Link>
            )}
          </nav>

          <div className="pt-3 border-t border-[#DEDED8] dark:border-[#3A413B] flex flex-col gap-2">
            {user ? (
              <>
                <Link
                  to="/me"
                  onClick={() => setMobileOpen(false)}
                  className="py-2 text-xs font-mono text-[#121212] dark:text-[#F3F4F0] flex items-center gap-2"
                >
                  <User className="w-4 h-4" />
                  Account Settings ({user.name})
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full text-left py-2 text-xs font-mono uppercase text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-[#F3F4F0]"
                >
                  LOG OUT
                </button>
              </>
            ) : (
              <div className="flex flex-col gap-2 pt-1">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="w-full text-center py-2.5 text-xs font-mono uppercase border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0]"
                >
                  SIGN IN
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="w-full text-center py-2.5 text-xs font-mono font-bold uppercase bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A]"
                >
                  GET STARTED
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
