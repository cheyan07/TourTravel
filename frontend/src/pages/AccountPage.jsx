import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  User,
  Mail,
  Briefcase,
  Settings,
  AlertCircle,
  Image as ImageIcon,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { userService, tourService } from '../services/api';
import { showToast } from '../components/ui/Toast';
import TourImageManager from '../components/admin/TourImageManager';
import {
  getTourImageUrl,
  getUserImageUrl,
  handleImageError,
  isCloudinaryUrl,
  DEFAULT_USER_AVATAR,
} from '../utils/imageHelper';

export default function AccountPage() {
  const { user, updateUser } = useAuth();

  // Profile state
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const fileInputRef = useRef(null);

  // Password state
  const [passwordCurrent, setPasswordCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Admin Media Management state
  const [adminTours, setAdminTours] = useState([]);
  const [loadingAdminTours, setLoadingAdminTours] = useState(false);
  const [selectedMediaTour, setSelectedMediaTour] = useState(null);

  useEffect(() => {
    document.title = 'Account Settings — TourTravel';
    if (user) {
      setName(user.name || '');
      setEmail(user.email || '');
    }

    if (user?.role === 'admin' || user?.role === 'lead-guide') {
      setLoadingAdminTours(true);
      tourService
        .getAll({
          limit: 50,
          fields: 'name,slug,imageCover,images,imageCoverPublicId,imagePublicIds',
        })
        .then(res => {
          const list = res.data?.data || res.data || [];
          setAdminTours(Array.isArray(list) ? list : []);
        })
        .catch(() => {})
        .finally(() => setLoadingAdminTours(false));
    }
  }, [user]);

  const handleAdminTourUpdated = updatedTour => {
    setAdminTours(prev =>
      prev.map(t =>
        (t._id || t.id) === (selectedMediaTour?._id || selectedMediaTour?.id)
          ? { ...t, ...updatedTour }
          : t
      )
    );
    if (selectedMediaTour) {
      setSelectedMediaTour(prev => ({ ...prev, ...updatedTour }));
    }
  };

  const handlePhotoChange = e => {
    const file = e.target.files[0];
    if (file) {
      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif'];
      if (!allowedTypes.includes(file.type.toLowerCase())) {
        showToast('error', 'Please choose a valid image file (JPEG, PNG, WebP, or AVIF).');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast('error', 'Image file is too large! Maximum allowed size is 5MB.');
        return;
      }
      setPhotoFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleResetPhoto = async () => {
    if (!window.confirm('Reset your profile avatar back to the default image?')) return;
    setResetLoading(true);
    setProfileError('');
    try {
      const res = await userService.resetProfilePhoto();
      const updatedUser = res.data?.user || res.data?.data?.user;
      if (updatedUser) {
        updateUser(updatedUser);
      }
      setPhotoFile(null);
      setPhotoPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('success', 'Profile avatar reset to default.');
    } catch (err) {
      setProfileError(err.message || 'Failed to reset profile photo.');
      showToast('error', err.message || 'Failed to reset profile photo.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleProfileSubmit = async e => {
    e.preventDefault();
    setProfileError('');

    if (!name.trim()) {
      setProfileError('Please provide your display name.');
      return;
    }

    setProfileLoading(true);
    try {
      const formData = new FormData();
      formData.append('name', name.trim());
      if (photoFile) {
        formData.append('photo', photoFile);
      }

      const res = await userService.updateMe(formData);
      const updatedUser = res.data?.user || res.data?.data?.user;
      if (updatedUser) {
        updateUser(updatedUser);
      }
      setPhotoFile(null);
      setPhotoPreview(null);
      showToast('success', 'Profile settings updated.');
    } catch (err) {
      setProfileError(err.message || 'Failed to update profile settings.');
    } finally {
      setProfileLoading(false);
    }
  };

  const handlePasswordSubmit = async e => {
    e.preventDefault();
    setPasswordError('');

    if (!passwordCurrent) {
      setPasswordError('Please enter your current password.');
      return;
    }

    if (password.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }

    if (password !== passwordConfirm) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setPasswordLoading(true);
    try {
      await userService.updatePassword(passwordCurrent, password, passwordConfirm);
      setPasswordCurrent('');
      setPassword('');
      setPasswordConfirm('');
      showToast('success', 'Security credentials updated successfully.');
    } catch (err) {
      setPasswordError(err.message || 'Failed to update password.');
    } finally {
      setPasswordLoading(false);
    }
  };

  const isDefaultPhoto =
    !user?.photo ||
    user.photo === 'default.jpg' ||
    user.photo.endsWith('/default.jpg') ||
    user.photo === DEFAULT_USER_AVATAR;

  const currentAvatar = getUserImageUrl(user?.photo, { width: 200, height: 200 });
  const avatarSrc = photoPreview || currentAvatar;

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid py-12 md:py-16 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-6">
        {/* Header */}
        <div className="mb-8 pb-6 border-b border-[#DEDED8] dark:border-[#3A413B]">
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-1">
            USER TELEMETRY & PROFILE
          </span>
          <h1 className="text-3xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
            Personal Settings
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Navigation Sidebar */}
          <div className="md:col-span-1 space-y-4">
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-4 shadow-xs font-mono transition-colors">
              <div className="flex items-center gap-3 pb-4 border-b border-[#DEDED8] dark:border-[#3A413B] mb-4">
                <img
                  src={avatarSrc}
                  alt={user?.name || 'User avatar'}
                  className="w-12 h-12 object-cover border border-[#DEDED8] dark:border-[#3A413B]"
                  onError={e => handleImageError(e, 'avatar')}
                />
                <div className="overflow-hidden">
                  <p className="text-xs font-bold text-[#121212] dark:text-[#F3F4F0] truncate">
                    {user?.name}
                  </p>
                  <span className="text-[10px] text-[#121212] dark:text-[#17251A] bg-[#63F76B] px-1.5 py-0.2 uppercase font-bold inline-block">
                    {user?.role || 'TRAVELER'}
                  </span>
                </div>
              </div>

              <nav className="space-y-1 text-xs">
                <Link
                  to="/me"
                  className="flex items-center gap-2.5 px-3 py-2 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] font-bold"
                >
                  <Settings className="w-3.5 h-3.5 text-[#63F76B] dark:text-[#17251A]" />
                  <span>SETTINGS</span>
                </Link>
                <Link
                  to="/my-tours"
                  className="flex items-center gap-2.5 px-3 py-2 text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-[#F3F4F0] hover:bg-[#FAFAF8] dark:hover:bg-[#272C28] transition-colors"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>BOOKINGS</span>
                </Link>
              </nav>

              {(user?.role === 'admin' || user?.role === 'lead-guide') && (
                <div className="mt-6 pt-4 border-t border-[#DEDED8] dark:border-[#3A413B]">
                  <span className="text-[9px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2 font-bold">
                    ADMIN PRIVILEGES
                  </span>
                  <span className="text-[10px] text-[#121212] dark:text-[#F3F4F0] block mb-2 font-mono">
                    Cloudinary Pipeline Active
                  </span>
                  <a
                    href="#media-management"
                    className="font-mono text-xs text-[#63F76B] hover:underline flex items-center gap-1 font-bold"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    MANAGE TOUR MEDIA ↓
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Settings Content Area */}
          <div className="md:col-span-3 space-y-8">
            {/* Form 1: Profile & Photo */}
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-6 md:p-8 shadow-xs transition-colors">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-1">
                01. TRAVELER PROFILE
              </span>
              <h2 className="text-xl font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight mb-2">
                Identity & Contact Details
              </h2>
              <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-6 font-sans">
                Modify your public display name, notification email, and avatar photo.
              </p>

              {profileError && (
                <div className="mb-6 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{profileError}</span>
                </div>
              )}

              <form onSubmit={handleProfileSubmit} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="account-name"
                      className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                    >
                      FULL NAME
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8E8E8A]" />
                      <input
                        id="account-name"
                        type="text"
                        required
                        value={name}
                        onChange={e => setName(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="account-email"
                      className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                    >
                      EMAIL ADDRESS
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8E8E8A]" />
                      <input
                        id="account-email"
                        type="email"
                        readOnly
                        aria-readonly="true"
                        title="Primary verified email is locked for account security"
                        value={email}
                        className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#F2F2EE] dark:bg-[#141715] text-[#6B6B67] dark:text-[#8C938D] cursor-not-allowed focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {/* Photo Upload */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] font-bold">
                      PROFILE AVATAR
                    </label>
                    {isCloudinaryUrl(user?.photo) && (
                      <span className="font-mono text-[9px] uppercase tracking-wider text-[#63F76B] bg-[#121212] dark:bg-[#171A18] px-2 py-0.5 border border-[#3A413B]">
                        CLOUDINARY HOSTED
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 border border-[#ECECE6] dark:border-[#2D332E] bg-[#FAFAF8] dark:bg-[#1B201D] transition-colors">
                    <div className="relative flex-shrink-0">
                      <img
                        src={avatarSrc}
                        alt="Profile avatar"
                        className="w-16 h-16 object-cover border border-[#DEDED8] dark:border-[#3A413B]"
                        onError={e => handleImageError(e, 'avatar')}
                      />
                      {photoPreview && (
                        <span className="absolute -bottom-2 -right-1 bg-[#63F76B] text-[#121212] font-mono text-[8px] font-bold px-1.5 py-0.2 uppercase border border-[#121212] shadow-xs">
                          PREVIEW
                        </span>
                      )}
                    </div>

                    <div className="flex-1 space-y-2">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        ref={fileInputRef}
                        onChange={handlePhotoChange}
                        className="hidden"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={profileLoading || resetLoading}
                          className="px-3.5 py-1.5 bg-white dark:bg-[#272C28] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F0F0EA] dark:hover:bg-[#2E342F] border border-[#DEDED8] dark:border-[#3A413B] font-mono text-xs uppercase tracking-wider font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {photoPreview ? 'CHOOSE DIFFERENT PHOTO' : 'CHANGE PHOTO'}
                        </button>

                        {photoPreview && (
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoFile(null);
                              setPhotoPreview(null);
                              if (fileInputRef.current) fileInputRef.current.value = '';
                            }}
                            disabled={profileLoading}
                            className="px-3 py-1.5 bg-transparent text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] font-mono text-xs uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            CANCEL
                          </button>
                        )}

                        {!photoPreview && !isDefaultPhoto && (
                          <button
                            type="button"
                            onClick={handleResetPhoto}
                            disabled={profileLoading || resetLoading}
                            className="px-3 py-1.5 bg-transparent text-red-600 dark:text-red-400 hover:underline font-mono text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {resetLoading ? 'RESETTING...' : 'RESET TO DEFAULT'}
                          </button>
                        )}
                      </div>

                      <p className="font-mono text-[10px] text-[#8E8E8A]">
                        {photoPreview
                          ? 'Unsaved local preview. Click "Save Settings" below to upload to Cloudinary.'
                          : 'Supports JPEG, PNG, WebP, AVIF up to 5MB. Resized automatically to 500×500 px.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={profileLoading}
                    className="px-6 py-2.5 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs uppercase tracking-wider font-bold border border-[#121212] dark:border-[#63F76B] transition-colors disabled:opacity-50"
                  >
                    {profileLoading ? 'SAVING...' : 'SAVE SETTINGS'}
                  </button>
                </div>
              </form>
            </div>

            {/* Form 2: Password Change */}
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-6 md:p-8 shadow-xs transition-colors">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-1">
                02. SECURITY CREDENTIALS
              </span>
              <h2 className="text-xl font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight mb-2">
                Change Password
              </h2>
              <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-6 font-sans">
                Update your security password used for session authentication.
              </p>

              {passwordError && (
                <div className="mb-6 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{passwordError}</span>
                </div>
              )}

              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="passwordCurrent"
                    className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                  >
                    CURRENT PASSWORD
                  </label>
                  <input
                    id="passwordCurrent"
                    type="password"
                    required
                    placeholder="••••••••"
                    value={passwordCurrent}
                    onChange={e => setPasswordCurrent(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="passwordNew"
                      className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                    >
                      NEW PASSWORD (MIN 8)
                    </label>
                    <input
                      id="passwordNew"
                      type="password"
                      required
                      placeholder="••••••••"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="passwordConfirmNew"
                      className="block font-mono text-[10px] uppercase tracking-widest text-[#121212] dark:text-[#F3F4F0] mb-1 font-bold"
                    >
                      CONFIRM NEW PASSWORD
                    </label>
                    <input
                      id="passwordConfirmNew"
                      type="password"
                      required
                      placeholder="••••••••"
                      value={passwordConfirm}
                      onChange={e => setPasswordConfirm(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={passwordLoading}
                    className="px-6 py-2.5 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs uppercase tracking-wider font-bold border border-[#121212] dark:border-[#63F76B] transition-colors disabled:opacity-50"
                  >
                    {passwordLoading ? 'UPDATING...' : 'UPDATE PASSWORD'}
                  </button>
                </div>
              </form>
            </div>

            {/* Form 3: Expedition Media Management (Admin / Lead-guide only) */}
            {(user?.role === 'admin' || user?.role === 'lead-guide') && (
              <div
                id="media-management"
                className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-6 md:p-8 shadow-xs transition-colors scroll-mt-24"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-[#63F76B] font-bold">
                    03. MEDIA ASSET HUB
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D]">
                    CLOUDINARY PIPELINE
                  </span>
                </div>
                <h2 className="text-xl font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight mb-2">
                  Expedition Photography & Covers
                </h2>
                <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-6 font-sans">
                  Upload, replace, and optimize cover photos and multi-image route galleries for
                  each tour in your catalog.
                </p>

                {loadingAdminTours ? (
                  <div className="py-8 text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
                    LOADING EXPEDITIONS...
                  </div>
                ) : adminTours.length === 0 ? (
                  <div className="py-8 text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D] border border-dashed border-[#DEDED8] dark:border-[#3A413B]">
                    NO EXPEDITIONS FOUND IN DATABASE.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {adminTours.map(t => (
                      <div
                        key={t._id || t.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between p-3 border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] hover:border-[#121212] dark:hover:border-[#63F76B] transition-colors gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={getTourImageUrl(t.imageCover, { width: 120, height: 80 })}
                            alt={t.name}
                            className="w-16 h-11 object-cover border border-[#DEDED8] dark:border-[#3A413B] bg-[#1E1E1E] flex-shrink-0"
                            loading="lazy"
                          />
                          <div>
                            <h4 className="text-xs font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
                              {t.name}
                            </h4>
                            <div className="flex items-center gap-2 mt-0.5 font-mono text-[10px] text-[#6B6B67] dark:text-[#8C938D]">
                              <span>GALLERY: {t.images?.length || 0} IMAGES</span>
                              {t.imageCoverPublicId && (
                                <span className="text-[#63F76B]">· CLOUDINARY ACTIVE</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-auto">
                          <Link
                            to={`/tour/${t.slug}`}
                            className="p-1.5 border border-[#DEDED8] dark:border-[#3A413B] text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] text-xs font-mono"
                            title="View tour page"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => setSelectedMediaTour(t)}
                            className="px-3 py-1.5 bg-[#63F76B] text-[#121212] font-mono text-xs uppercase font-extrabold hover:bg-[#52e45a] transition-colors flex items-center gap-1.5"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            MANAGE MEDIA
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cloudinary Image Manager Modal */}
      {selectedMediaTour && (
        <TourImageManager
          tour={selectedMediaTour}
          isOpen={Boolean(selectedMediaTour)}
          onClose={() => setSelectedMediaTour(null)}
          onTourUpdated={handleAdminTourUpdated}
        />
      )}
    </div>
  );
}
