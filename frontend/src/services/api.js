import axios from 'axios';

const RAW_API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';
export const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'tourtravel_jwt';

const getStoredToken = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
};

const persistAuthToken = data => {
  try {
    if (typeof window !== 'undefined' && data?.token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    }
  } catch {
    // Ignore storage errors (e.g. strict privacy modes) and rely on cookies
  }
  return data;
};

const clearStoredToken = () => {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
};

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

// Request interceptor to attach Bearer fallback (for cross-origin cookie-restricted browsers) and handle FormData headers
api.interceptors.request.use(config => {
  const token = getStoredToken();
  if (token && config.headers && !config.headers.Authorization && !config.headers.authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  if (config.data instanceof FormData) {
    // When sending FormData, remove Content-Type completely so the browser sets multipart/form-data with boundary
    if (config.headers) {
      if (typeof config.headers.delete === 'function') {
        config.headers.delete('Content-Type');
        config.headers.delete('content-type');
      }
      delete config.headers['Content-Type'];
      delete config.headers['content-type'];
    }
  } else if (config.headers && !config.headers['Content-Type'] && !config.headers['content-type']) {
    config.headers['Content-Type'] = 'application/json';
  }
  return config;
});

// Response interceptor for centralized error handling
api.interceptors.response.use(
  response => response,
  error => {
    if (error.response) {
      const { status, data, headers } = error.response;
      const rawRetry = data?.retryAfter ?? headers?.['retry-after'];
      const parsedRetry = typeof rawRetry === 'number' ? rawRetry : parseInt(rawRetry, 10);
      const retryAfter =
        Number.isFinite(parsedRetry) && parsedRetry > 0 ? Math.ceil(parsedRetry) : undefined;

      // Auto-redirect to login on 401 (not for auth endpoints)
      if (
        status === 401 &&
        !error.config.url.includes('/login') &&
        !error.config.url.includes('/signup')
      ) {
        clearStoredToken();
        // Don't redirect if we're just checking auth status
        if (!error.config._silentAuth) {
          window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        }
      }

      return Promise.reject({
        status,
        message: data?.message || 'Something went wrong',
        retryAfter,
        data,
      });
    }

    if (error.request) {
      return Promise.reject({
        status: 0,
        message: 'Network error. Please check your connection.',
      });
    }

    return Promise.reject({
      status: 0,
      message: error.message || 'An unexpected error occurred',
    });
  }
);

// ===== Tour Services =====
export const tourService = {
  getAll: (params = {}) => api.get('/api/v1/tours', { params }).then(res => res.data),

  getOne: id => api.get(`/api/v1/tours/${id}`).then(res => res.data),

  getBySlug: slug => api.get(`/api/v1/tours/slug/${slug}`).then(res => res.data),

  getTopCheap: () => api.get('/api/v1/tours/top-5-cheap').then(res => res.data),

  getStats: () => api.get('/api/v1/tours/tour-stats').then(res => res.data),
};

// ===== Auth Services =====
export const authService = {
  login: (email, password) =>
    api.post('/api/v1/users/login', { email, password }).then(res => persistAuthToken(res.data)),

  requestOtp: (name, email) =>
    api.post('/api/v1/users/signup/request-otp', { name, email }).then(res => res.data),

  completeSignup: (email, otp, name, password, passwordConfirm) =>
    api
      .post('/api/v1/users/signup/complete', {
        email,
        otp,
        name,
        password,
        passwordConfirm,
      })
      .then(res => persistAuthToken(res.data)),

  resendOtp: email => api.post('/api/v1/users/signup/resend-otp', { email }).then(res => res.data),

  signup: (name, email, password, passwordConfirm) =>
    api
      .post('/api/v1/users/signup', { name, email, password, passwordConfirm })
      .then(res => persistAuthToken(res.data)),

  logout: () =>
    api
      .get('/api/v1/users/logout')
      .then(res => res.data)
      .finally(() => {
        clearStoredToken();
      }),

  forgotPassword: email =>
    api.post('/api/v1/users/forgotPassword', { email }).then(res => res.data),

  resetPassword: (token, password, passwordConfirm) =>
    api
      .patch(`/api/v1/users/resetPassword/${token}`, {
        password,
        passwordConfirm,
      })
      .then(res => persistAuthToken(res.data)),
};

// ===== User Services =====
export const userService = {
  getMe: () => api.get('/api/v1/users/me', { _silentAuth: true }).then(res => res.data),

  updateMe: formData =>
    api
      .patch('/api/v1/users/updateMe', formData, {
        headers: { 'Content-Type': undefined },
      })
      .then(res => res.data),

  resetProfilePhoto: () => api.delete('/api/v1/users/photo').then(res => res.data),

  updatePassword: (passwordCurrent, password, passwordConfirm) =>
    api
      .patch('/api/v1/users/updateMyPassword', {
        passwordCurrent,
        password,
        passwordConfirm,
      })
      .then(res => persistAuthToken(res.data)),
};

// ===== Booking Services =====
export const bookingService = {
  getCheckoutSession: (tourId, payloadOrKey) => {
    let body = {};
    let headers = {};
    if (typeof payloadOrKey === 'string') {
      headers['idempotency-key'] = payloadOrKey;
    } else if (payloadOrKey && typeof payloadOrKey === 'object') {
      const { idempotencyKey, ...restPayload } = payloadOrKey;
      body = restPayload;
      if (idempotencyKey) {
        headers['idempotency-key'] = idempotencyKey;
      }
    }
    return api
      .post(`/api/v1/bookings/checkout-session/${tourId}`, body, { headers })
      .then(res => res.data);
  },

  verifySession: sessionId =>
    api.post('/api/v1/bookings/verify-session', { sessionId }).then(res => res.data),

  reconcileBooking: bookingId =>
    api.post(`/api/v1/bookings/${bookingId}/reconcile`).then(res => res.data),

  getSessionStatus: sessionId =>
    api.get(`/api/v1/bookings/session-status/${sessionId}`).then(res => res.data),

  getMyBookings: () => api.get('/api/v1/bookings/my-bookings').then(res => res.data),
};

// ===== Review Services =====
export const reviewService = {
  getTourReviews: tourId => api.get(`/api/v1/tours/${tourId}/reviews`).then(res => res.data),

  create: (tourId, review, rating) =>
    api.post(`/api/v1/tours/${tourId}/reviews`, { review, rating }).then(res => res.data),

  update: (id, review, rating) =>
    api.patch(`/api/v1/reviews/${id}`, { review, rating }).then(res => res.data),

  delete: id => api.delete(`/api/v1/reviews/${id}`).then(res => res.data),
};

// ===== Tour Image Services (Cloudinary & Admin Image Management) =====
export const tourImageService = {
  getConfig: tourId => api.get(`/api/v1/tours/${tourId}/image-config`).then(res => res.data),

  uploadCover: (tourId, file, onUploadProgress) => {
    const formData = new FormData();
    formData.append('imageCover', file);
    return api
      .post(`/api/v1/tours/${tourId}/image-cover`, formData, {
        headers: { 'Content-Type': undefined },
        onUploadProgress,
      })
      .then(res => res.data);
  },

  deleteCover: tourId => api.delete(`/api/v1/tours/${tourId}/image-cover`).then(res => res.data),

  uploadGallery: (tourId, files, onUploadProgress) => {
    const formData = new FormData();
    Array.from(files).forEach(file => {
      formData.append('images', file);
    });
    return api
      .post(`/api/v1/tours/${tourId}/images`, formData, {
        headers: { 'Content-Type': undefined },
        onUploadProgress,
      })
      .then(res => res.data);
  },

  deleteGalleryImage: (tourId, payload) =>
    api.delete(`/api/v1/tours/${tourId}/images`, { data: payload }).then(res => res.data),

  updateManualUrls: (tourId, data) =>
    api.patch(`/api/v1/tours/${tourId}/image-urls`, data).then(res => res.data),
};

export default api;
