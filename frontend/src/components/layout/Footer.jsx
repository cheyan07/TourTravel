import { Link } from 'react-router-dom';

const CURRENT_YEAR = new Date().getFullYear();

export default function Footer() {
  return (
    <footer className="bg-[#121212] dark:bg-[#121413] text-white border-t border-[#262626] dark:border-[#3A413B] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 pb-12 border-b border-[#262626] dark:border-[#272C28]">
          {/* Brand Column */}
          <div className="space-y-4">
            <Link to="/" className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xs bg-white border border-transparent dark:border-[#3A413B] overflow-hidden flex items-center justify-center">
                <img src="/logo.jpg" alt="TourTravel Logo" className="w-full h-full object-cover" />
              </div>
              <span className="font-extrabold tracking-tight text-base uppercase text-white">
                TOURTRAVEL
              </span>
            </Link>
            <p className="text-xs text-[#8E8E8A] leading-relaxed max-w-xs font-sans">
              Precision-planned wilderness expeditions with certified mountain guides, live GPS
              mapping, and verified post-trip reviews.
            </p>
            <div className="flex items-center gap-2 font-mono text-[11px] text-[#63F76B]">
              <span className="w-2 h-2 bg-[#63F76B] inline-block animate-pulse" />
              <span>BOOKING SYSTEM OPERATIONAL</span>
            </div>
          </div>

          {/* Navigation Column */}
          <div>
            <h4 className="font-mono text-[11px] uppercase tracking-widest text-[#63F76B] mb-4">
              01. EXPLORATION
            </h4>
            <ul className="space-y-2.5 font-mono text-xs">
              <li>
                <Link to="/tours" className="text-[#A3A39E] hover:text-white transition-colors">
                  All Expeditions
                </Link>
              </li>
              <li>
                <Link
                  to="/tours?difficulty=easy"
                  className="text-[#A3A39E] hover:text-white transition-colors"
                >
                  Easy Trails
                </Link>
              </li>
              <li>
                <Link
                  to="/tours?difficulty=medium"
                  className="text-[#A3A39E] hover:text-white transition-colors"
                >
                  Moderate Routes
                </Link>
              </li>
              <li>
                <Link
                  to="/tours?difficulty=difficult"
                  className="text-[#A3A39E] hover:text-white transition-colors"
                >
                  Expert Alpine
                </Link>
              </li>
            </ul>
          </div>

          {/* Account Column */}
          <div>
            <h4 className="font-mono text-[11px] uppercase tracking-widest text-[#63F76B] mb-4">
              02. PLATFORM
            </h4>
            <ul className="space-y-2.5 font-mono text-xs">
              <li>
                <Link to="/login" className="text-[#A3A39E] hover:text-white transition-colors">
                  Traveler Sign In
                </Link>
              </li>
              <li>
                <Link to="/signup" className="text-[#A3A39E] hover:text-white transition-colors">
                  Create Account
                </Link>
              </li>
              <li>
                <Link to="/my-tours" className="text-[#A3A39E] hover:text-white transition-colors">
                  Reserved Bookings
                </Link>
              </li>
              <li>
                <Link to="/me" className="text-[#A3A39E] hover:text-white transition-colors">
                  Account Settings
                </Link>
              </li>
            </ul>
          </div>

          {/* Technology & Security Column */}
          <div>
            <h4 className="font-mono text-[11px] uppercase tracking-widest text-[#63F76B] mb-4">
              03. INFRASTRUCTURE
            </h4>
            <div className="space-y-2 font-mono text-xs text-[#A3A39E]">
              <div className="flex items-center justify-between border-b border-[#262626] pb-1.5">
                <span className="text-[11px]">PAYMENT ENGINE</span>
                <span className="text-white text-[11px]">STRIPE 256-BIT</span>
              </div>
              <div className="flex items-center justify-between border-b border-[#262626] pb-1.5">
                <span className="text-[11px]">GEOLOCATION</span>
                <span className="text-white text-[11px]">MAPBOX GL</span>
              </div>
              <div className="flex items-center justify-between border-b border-[#262626] pb-1.5">
                <span className="text-[11px]">DATA STORE</span>
                <span className="text-white text-[11px]">MONGODB CLUSTER</span>
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[11px]">FRONTEND</span>
                <span className="text-white text-[11px]">REACT + VITE</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Alignment Row */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 font-mono text-[11px] text-[#6B6B67]">
          <p>&copy; {CURRENT_YEAR} TOURTRAVEL EXPEDITIONS. ALL RIGHTS RESERVED.</p>
          <div className="flex items-center gap-6">
            <span>CURATED FOR WORLDWIDE BACKCOUNTRY TRAVEL</span>
            <span className="text-[#63F76B]">VERIFIED SECURE</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
