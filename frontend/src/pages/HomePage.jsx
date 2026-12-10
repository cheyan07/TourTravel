import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, MapPin, Navigation } from 'lucide-react';
import { tourService } from '../services/api';
import TourCard from '../components/tours/TourCard';
import TourCardSkeleton from '../components/tours/TourCardSkeleton';
import TourMap from '../components/maps/TourMap';
import { getTourImageUrl, handleImageError } from '../utils/imageHelper';

export default function HomePage() {
  const [allTours, setAllTours] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    document.title = 'TourTravel — Curated Wilderness Expeditions';
    const fetchTours = async () => {
      try {
        const res = await tourService.getAll();
        const tours = res?.data?.data || res?.data || [];
        setAllTours(Array.isArray(tours) ? tours : []);
      } catch (err) {
        setError(err.message || 'Failed to load featured adventures.');
      } finally {
        setLoading(false);
      }
    };
    fetchTours();
  }, []);

  // Top 3 highest rated tours for Section 01
  const featuredTours = [...allTours]
    .sort((a, b) => (b.ratingsAverage || 0) - (a.ratingsAverage || 0))
    .slice(0, 3);
  const leadTour = featuredTours[0];
  const supportingTours = featuredTours.slice(1, 3);

  // Dedicated tour entities for the editorial telemetry showcases
  const ladakhTour =
    allTours.find(
      t => t.slug === 'the-ladakh-explorer' || t.name?.toLowerCase().includes('ladakh')
    ) || allTours[0];

  const rajasthanTour =
    allTours.find(
      t => t.slug === 'the-royal-rajasthan-trail' || t.name?.toLowerCase().includes('rajasthan')
    ) ||
    allTours[1] ||
    allTours[0];

  return (
    <div className="bg-white dark:bg-[#171A18] text-[#141414] dark:text-[#F3F4F0] min-h-screen transition-colors duration-200">
      {/* =========================================================================
          HERO COMPOSITION (Bright Editorial with QuickNode Signature Aesthetics)
         ========================================================================= */}
      <section className="relative border-b border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid overflow-hidden transition-colors">
        <div className="max-w-7xl mx-auto px-6 pt-16 pb-20 md:pt-24 md:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
            {/* Left Column: Typography & CTAs */}
            <div className="lg:col-span-7 space-y-6">
              {/* Technical Monospace Badge */}
              <div className="inline-flex items-center gap-2.5 px-3 py-1 bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] shadow-2xs transition-colors">
                <span className="w-2 h-2 bg-[#63F76B] animate-pulse" />
                <span className="font-mono text-xs uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0] font-semibold">
                  2026 EXPEDITION CALENDAR ACTIVE
                </span>
              </div>

              {/* Bold Editorial Headline with Vivid Green Flat Highlight */}
              <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-[#121212] dark:text-[#F3F4F0] leading-[1.05]">
                Find your next trail.
                <br />
                Make it{' '}
                <span className="bg-[#63F76B] text-[#121212] dark:text-[#17251A] px-3 py-0.5 inline-block font-black">
                  unforgettable
                </span>
                .
              </h1>

              {/* Concise Truthful Description */}
              <p className="text-base sm:text-lg text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed max-w-xl font-sans">
                Curated wilderness treks led by certified mountain guides. Explore interactive daily
                GPS waypoints, transparent pricing, and instant Stripe Checkout reservations.
              </p>

              {/* Rectangular Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/tours"
                  className="px-6 py-3.5 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold inline-flex items-center gap-2 border border-[#121212] dark:border-[#63F76B] transition-colors"
                >
                  <span>EXPLORE ALL TOURS</span>
                  <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                </Link>
                <Link
                  to="/signup"
                  className="px-6 py-3.5 bg-white dark:bg-[#202421] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F4F4F0] dark:hover:bg-[#272C28] font-mono text-xs uppercase tracking-wider font-semibold inline-flex items-center gap-2 border border-[#DEDED8] dark:border-[#3A413B] transition-colors"
                >
                  CREATE FREE ACCOUNT
                </Link>
              </div>

              {/* Technical Descriptors Row */}
              <div className="pt-8 border-t border-[#DEDED8] dark:border-[#3A413B] flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[11px] text-[#6B6B67] dark:text-[#8C938D]">
                <span className="flex items-center gap-1.5 text-[#121212] dark:text-[#F3F4F0] font-medium">
                  <span className="text-[#63F76B]">✓</span> CURATED ADVENTURES
                </span>
                <span className="text-[#DEDED8] dark:text-[#3A413B]">|</span>
                <span className="flex items-center gap-1.5 text-[#121212] dark:text-[#F3F4F0] font-medium">
                  <span className="text-[#63F76B]">✓</span> 100% VERIFIED GUIDES
                </span>
                <span className="text-[#DEDED8] dark:text-[#3A413B]">|</span>
                <span className="flex items-center gap-1.5 text-[#121212] dark:text-[#F3F4F0] font-medium">
                  <span className="text-[#63F76B]">✓</span> STRIPE SECURE BOOKING
                </span>
              </div>
            </div>

            {/* Right Column: Technical Framed Travel Telemetry Visual */}
            <div className="lg:col-span-5">
              <div className="border border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421] p-2 shadow-sm transition-colors">
                {/* Visual Header Bar */}
                <div className="flex items-center justify-between px-3 py-2 bg-[#121212] dark:bg-[#171A18] text-white font-mono text-[11px] border-b border-[#DEDED8] dark:border-[#3A413B]">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 bg-[#63F76B]" />
                    <span className="font-semibold tracking-wider">EXPEDITION_ROUTE · 01</span>
                  </div>
                  <span className="text-[#A3A39E] dark:text-[#8C938D]">
                    {ladakhTour?.startLocation?.coordinates?.length === 2
                      ? `${ladakhTour.startLocation.coordinates[1]}° N, ${ladakhTour.startLocation.coordinates[0]}° E`
                      : '34.1526° N, 77.5771° E'}
                  </span>
                </div>

                {/* Hero Editorial Photograph */}
                <div className="relative h-64 sm:h-72 overflow-hidden bg-[#1E1E1E] border-b border-[#DEDED8] dark:border-[#3A413B] group">
                  <Link
                    to={`/tour/${ladakhTour?.slug || 'the-ladakh-explorer'}`}
                    className="block w-full h-full"
                  >
                    <img
                      src={getTourImageUrl(ladakhTour?.imageCover, {
                        width: 1000,
                        height: 700,
                      })}
                      alt={ladakhTour?.name || 'Featured Ladakh Himalayan Expedition'}
                      className="w-full h-full object-cover grayscale-20 group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700"
                      onError={e =>
                        handleImageError(e, 'cover', ladakhTour?.name || 'The Ladakh Explorer')
                      }
                    />
                  </Link>
                  <div className="absolute bottom-3 left-3 bg-[#121212]/90 dark:bg-[#171A18]/90 backdrop-blur-xs text-white px-3 py-1 font-mono text-[11px] border border-white/10 dark:border-white/20 flex items-center gap-2 pointer-events-none">
                    <MapPin className="w-3.5 h-3.5 text-[#63F76B]" />
                    <span>
                      {ladakhTour?.startLocation?.description?.toUpperCase() ||
                        'LEH, LADAKH, INDIA'}
                    </span>
                  </div>
                </div>

                {/* Waypoint Telemetry Matrix */}
                <div className="p-4 bg-[#FAFAF8] dark:bg-[#272C28] space-y-3 font-mono text-xs transition-colors">
                  <div className="flex items-center justify-between text-[#6B6B67] dark:text-[#8C938D] text-[10px] uppercase tracking-wider border-b border-[#ECECE6] dark:border-[#3A413B] pb-2">
                    <span>WAYPOINT STAGES</span>
                    <span>DAILY ELEVATION GAIN</span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[#121212] dark:text-[#F3F4F0]">
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-[#63F76B]" />
                        <span className="font-semibold">Day 01 · Thiksey Monastery</span>
                      </div>
                      <span className="text-[#6B6B67] dark:text-[#8C938D] text-[11px]">+350m</span>
                    </div>

                    <div className="flex items-center justify-between text-[#121212] dark:text-[#F3F4F0]">
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-[#63F76B]" />
                        <span className="font-semibold">Day 02 · Khardung La Pass</span>
                      </div>
                      <span className="text-[#6B6B67] dark:text-[#8C938D] text-[11px]">
                        +1,830m
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[#121212] dark:text-[#F3F4F0]">
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-[#63F76B]" />
                        <span className="font-semibold">Day 05 · Pangong Tso Lake</span>
                      </div>
                      <span className="text-[#6B6B67] dark:text-[#8C938D] text-[11px]">+480m</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#ECECE6] dark:border-[#3A413B] flex items-center justify-between">
                    <span className="text-[11px] text-[#6B6B67] dark:text-[#8C938D]">
                      CONFIRMED DEPARTURE
                    </span>
                    <span className="bg-[#63F76B] text-[#121212] dark:text-[#17251A] text-[10px] font-bold px-2 py-0.5">
                      SEATS OPEN
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 01: FEATURED ADVENTURES (Asymmetrical Editorial Grid)
         ========================================================================= */}
      <section className="py-20 border-b border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#171A18] transition-colors">
        <div className="max-w-7xl mx-auto px-6">
          {/* Section Header with QuickNode-Style Numbering */}
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 pb-6 border-b border-[#DEDED8] dark:border-[#3A413B] gap-4">
            <div>
              <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2">
                01. FEATURED EXPEDITIONS
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
                Journeys worth taking.
              </h2>
            </div>
            <Link
              to="/tours"
              className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0] hover:text-[#6B6B67] dark:hover:text-[#63F76B] font-semibold self-start md:self-auto transition-colors"
            >
              <span>VIEW ALL EXPEDITIONS</span>
              <ArrowRight className="w-4 h-4 text-[#63F76B]" />
            </Link>
          </div>

          {/* Loading Skeletons */}
          {loading && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map(i => (
                <TourCardSkeleton key={i} />
              ))}
            </div>
          )}

          {error && (
            <div className="p-6 border border-red-500 bg-red-50 dark:bg-red-950/20 text-red-600 dark:text-red-400 font-mono text-xs">
              ERROR LOADING EXPEDITIONS: {error}
            </div>
          )}

          {/* Asymmetrical Grid: 1 Large Primary + 2 Supporting */}
          {!loading && leadTour && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              {/* Primary Featured Card (7 cols) */}
              <div className="lg:col-span-7 border border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421] flex flex-col justify-between group hover:border-[#121212] dark:hover:border-[#63F76B] transition-colors">
                <div className="relative h-72 sm:h-96 overflow-hidden bg-[#1E1E1E] border-b border-[#DEDED8] dark:border-[#3A413B]">
                  <img
                    src={getTourImageUrl(leadTour.imageCover, { width: 1400, height: 900 })}
                    alt={leadTour.name}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    onError={e => handleImageError(e, 'cover', leadTour.name)}
                  />
                  <div className="absolute top-4 left-4 flex items-center gap-2">
                    <span className="bg-[#63F76B] text-[#121212] dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider px-3 py-1">
                      TOP RATED EXPEDITION
                    </span>
                    <span className="bg-[#121212] dark:bg-[#171A18] text-white font-mono text-xs uppercase tracking-wider px-2.5 py-1 border border-[#2A2A2A] dark:border-[#3A413B]">
                      {leadTour.difficulty}
                    </span>
                  </div>
                  <div className="absolute top-4 right-4 hidden sm:flex items-center gap-1.5 bg-[#121212]/90 dark:bg-[#171A18]/90 backdrop-blur-xs text-white font-mono text-[10px] tracking-wider px-2.5 py-1 border border-white/10 dark:border-white/20">
                    <MapPin className="w-3 h-3 text-[#63F76B]" />
                    <span>GPS ROUTE TRACKED</span>
                  </div>
                  <div className="absolute bottom-4 left-4 right-4 bg-[#121212]/90 dark:bg-[#171A18]/90 backdrop-blur-xs text-white p-4 border border-white/10 dark:border-white/20 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-[#63F76B] uppercase tracking-widest block">
                        DEPARTURE BASE
                      </span>
                      <span className="text-sm font-semibold">
                        {leadTour.startLocation?.description || 'Trailhead'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-mono text-[#A3A39E] uppercase tracking-widest block">
                        DURATION
                      </span>
                      <span className="text-sm font-mono font-bold text-[#63F76B]">
                        {leadTour.duration} DAYS
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight mb-2">
                      {leadTour.name}
                    </h3>
                    <p className="text-sm text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed mb-4 font-sans">
                      {leadTour.summary}
                    </p>
                  </div>

                  {/* Interactive Route Waypoint Map Preview */}
                  {(leadTour.locations?.length > 0 || leadTour.startLocation) && (
                    <div className="my-4">
                      <div className="flex items-center justify-between pb-2 border-b border-[#ECECE6] dark:border-[#2D332E] mb-2.5 font-mono text-xs">
                        <div className="flex items-center gap-1.5 text-[#121212] dark:text-[#F3F4F0] font-bold uppercase tracking-wider text-[11px]">
                          <Navigation className="w-3.5 h-3.5 text-[#63F76B]" />
                          <span>EXPEDITION ROUTE WAYPOINTS</span>
                        </div>
                        <span className="text-[10px] bg-[#121212] dark:bg-[#171A18] text-[#63F76B] font-bold px-2 py-0.5 border border-[#2D332E] dark:border-[#3A413B]">
                          {(leadTour.locations?.length || 0) + (leadTour.startLocation ? 1 : 0)}{' '}
                          STOPS · LIVE GPS
                        </span>
                      </div>

                      <TourMap
                        locations={leadTour.locations}
                        startLocation={leadTour.startLocation}
                        mapHeight="h-[260px] sm:h-[300px]"
                        compact={true}
                      />
                    </div>
                  )}

                  <div className="pt-5 border-t border-[#ECECE6] dark:border-[#2D332E] flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-[#6B6B67] dark:text-[#8C938D] uppercase tracking-widest block">
                        TOTAL INVESTMENT
                      </span>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-3xl font-black text-[#121212] dark:text-[#F3F4F0]">
                          ₹{leadTour.price?.toLocaleString('en-IN')}
                        </span>
                        <span className="text-xs font-mono text-[#6B6B67] dark:text-[#8C938D]">
                          / TRAVELER
                        </span>
                      </div>
                    </div>
                    <Link
                      to={`/tour/${leadTour.slug}`}
                      className="px-6 py-3 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <span>INSPECT EXPEDITION</span>
                      <ArrowUpRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Supporting Cards (5 cols) */}
              <div className="lg:col-span-5 flex flex-col gap-6 justify-between">
                {supportingTours.map((tour, idx) => (
                  <TourCard key={tour._id || tour.id} tour={tour} index={idx + 1} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =========================================================================
          SECTION 02: ADVENTURE DISCOVERY & ROUTE ARCHITECTURE (Split Editorial)
         ========================================================================= */}
      <section className="py-20 border-b border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#202421] bg-dot-grid transition-colors">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Column: Editorial Content */}
            <div className="lg:col-span-6 space-y-6">
              <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block">
                02. EXPLORATION ARCHITECTURE
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight leading-tight">
                Every waypoint charted before you step on the trail.
              </h2>
              <p className="text-sm sm:text-base text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed">
                Backcountry journeys shouldn't involve guesswork. TourTravel provides fully mapped
                GPS itinerary coordinates, daily elevation breakdowns, safety equipment manifests,
                and direct communication with certified lead guides.
              </p>

              <div className="space-y-3 pt-2 font-mono text-xs">
                <div className="flex items-start gap-3 p-3 bg-white dark:bg-[#272C28] border border-[#DEDED8] dark:border-[#3A413B] transition-colors">
                  <span className="text-[#63F76B] font-bold">01/</span>
                  <div>
                    <span className="font-bold text-[#121212] dark:text-[#F3F4F0] block">
                      MAPBOX GEOSPATIAL VISUALIZATION
                    </span>
                    <span className="text-[#6B6B67] dark:text-[#8C938D] text-[11px]">
                      Interactive daily trail stops rendered with dynamic bounding and elevation
                      tags.
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 bg-white dark:bg-[#272C28] border border-[#DEDED8] dark:border-[#3A413B] transition-colors">
                  <span className="text-[#63F76B] font-bold">02/</span>
                  <div>
                    <span className="font-bold text-[#121212] dark:text-[#F3F4F0] block">
                      CERTIFIED BACKCOUNTRY SAFETY
                    </span>
                    <span className="text-[#6B6B67] dark:text-[#8C938D] text-[11px]">
                      1:8 guide-to-traveler ratios on technical alpine and high-altitude wilderness
                      routes.
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <Link
                  to="/tours"
                  className="px-6 py-3 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <span>BROWSE THE TRAIL CATALOG</span>
                  <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                </Link>
              </div>
            </div>

            {/* Right Column: Visual Telemetry Diagram */}
            <div className="lg:col-span-6">
              <div className="border border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#272C28] p-6 shadow-sm font-mono transition-colors">
                <div className="flex items-center justify-between pb-4 border-b border-[#DEDED8] dark:border-[#3A413B] mb-6">
                  <div className="flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-[#121212] dark:text-[#63F76B]" />
                    <span className="text-xs font-bold uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0]">
                      WAYPOINT TELEMETRY
                    </span>
                  </div>
                  <span className="text-[11px] text-[#121212] dark:text-[#17251A] font-semibold bg-[#63F76B] px-2 py-0.5">
                    GEOJSON 2D_SPHERE
                  </span>
                </div>

                {/* Technical Route Timeline */}
                <div className="space-y-6 relative pl-6 border-l-2 border-[#121212] dark:border-[#63F76B]">
                  <div className="relative">
                    <span className="absolute -left-[31px] top-0.5 w-3.5 h-3.5 bg-[#63F76B] border-2 border-[#121212] dark:border-[#171A18]" />
                    <span className="text-[10px] uppercase text-[#6B6B67] dark:text-[#8C938D] tracking-wider block">
                      STAGE 01 · ELEVATION 3,500M
                    </span>
                    <h4 className="text-sm font-bold text-[#121212] dark:text-[#F3F4F0]">
                      Base Camp & Acclimatization
                    </h4>
                    <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-0.5">
                      High-altitude acclimatization, oxygen telemetry checks, and monastery trail
                      briefing.
                    </p>
                  </div>

                  <div className="relative">
                    <span className="absolute -left-[31px] top-0.5 w-3.5 h-3.5 bg-white dark:bg-[#202421] border-2 border-[#121212] dark:border-[#63F76B]" />
                    <span className="text-[10px] uppercase text-[#6B6B67] dark:text-[#8C938D] tracking-wider block">
                      STAGE 02 · ELEVATION 5,359M
                    </span>
                    <h4 className="text-sm font-bold text-[#121212] dark:text-[#F3F4F0]">
                      Khardung La Alpine Pass Ascent
                    </h4>
                    <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-0.5">
                      Technical switchbacks across world-famous high-altitude passes with certified
                      expedition guides.
                    </p>
                  </div>

                  <div className="relative">
                    <span className="absolute -left-[31px] top-0.5 w-3.5 h-3.5 bg-white dark:bg-[#202421] border-2 border-[#121212] dark:border-[#63F76B]" />
                    <span className="text-[10px] uppercase text-[#6B6B67] dark:text-[#8C938D] tracking-wider block">
                      STAGE 03 · ELEVATION 4,225M
                    </span>
                    <h4 className="text-sm font-bold text-[#121212] dark:text-[#F3F4F0]">
                      Pangong Tso High-Altitude Camp
                    </h4>
                    <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-0.5">
                      Overnight wilderness outpost beside the turquoise Himalayan lake with hot
                      rations and astronomy.
                    </p>
                  </div>
                </div>

                <div className="mt-8 pt-4 border-t border-[#ECECE6] dark:border-[#3A413B] flex items-center justify-between text-xs text-[#6B6B67] dark:text-[#8C938D]">
                  <span>SATELLITE SYNC: ACTIVE</span>
                  <span className="text-[#121212] dark:text-[#F3F4F0] font-bold">
                    100% AUDITED TRAILS
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 03: WHY TOURTRAVEL (4-Quadrant Structured Matrix)
         ========================================================================= */}
      <section className="py-20 border-b border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#171A18] transition-colors">
        <div className="max-w-7xl mx-auto px-6">
          <div className="mb-12">
            <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2">
              03. CORE CAPABILITIES
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
              Engineered for wilderness confidence.
            </h2>
          </div>

          {/* 4-Quadrant Connected Grid with 1px Crisp Dividers */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border border-[#DEDED8] dark:border-[#3A413B]">
            <div className="p-8 border-b md:border-b-0 md:border-r border-[#DEDED8] dark:border-[#3A413B] hover:bg-[#FAFAF8] dark:hover:bg-[#202421] transition-colors">
              <div className="font-mono text-xs text-[#63F76B] bg-[#121212] dark:bg-[#202421] border border-transparent dark:border-[#3A413B] inline-block px-2 py-0.5 font-bold mb-4">
                01
              </div>
              <h3 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] mb-2 uppercase tracking-tight">
                Curated Expeditions
              </h3>
              <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed">
                Handpicked wilderness trails audited for elevation profiles, safety margins, and
                exceptional landscape photography.
              </p>
            </div>

            <div className="p-8 border-b md:border-b-0 lg:border-r border-[#DEDED8] dark:border-[#3A413B] hover:bg-[#FAFAF8] dark:hover:bg-[#202421] transition-colors">
              <div className="font-mono text-xs text-[#63F76B] bg-[#121212] dark:bg-[#202421] border border-transparent dark:border-[#3A413B] inline-block px-2 py-0.5 font-bold mb-4">
                02
              </div>
              <h3 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] mb-2 uppercase tracking-tight">
                Certified Lead Guides
              </h3>
              <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed">
                Every expedition is led by certified professionals with wilderness first responder
                training and extensive local trail knowledge.
              </p>
            </div>

            <div className="p-8 border-b md:border-b-0 md:border-r border-[#DEDED8] dark:border-[#3A413B] hover:bg-[#FAFAF8] dark:hover:bg-[#202421] transition-colors">
              <div className="font-mono text-xs text-[#63F76B] bg-[#121212] dark:bg-[#202421] border border-transparent dark:border-[#3A413B] inline-block px-2 py-0.5 font-bold mb-4">
                03
              </div>
              <h3 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] mb-2 uppercase tracking-tight">
                Stripe Checkout Engine
              </h3>
              <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed">
                Direct integration with Stripe Checkout. Webhook-verified bookings ensure your
                departure reservation is recorded instantly.
              </p>
            </div>

            <div className="p-8 hover:bg-[#FAFAF8] dark:hover:bg-[#202421] transition-colors">
              <div className="font-mono text-xs text-[#63F76B] bg-[#121212] dark:bg-[#202421] border border-transparent dark:border-[#3A413B] inline-block px-2 py-0.5 font-bold mb-4">
                04
              </div>
              <h3 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] mb-2 uppercase tracking-tight">
                Verified Reviews
              </h3>
              <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed">
                Authentic post-expedition ratings and transparent reviews from real travelers who
                have completed each documented itinerary.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 04: DARK FEATURE SECTION (QuickNode-Inspired Charcoal Block)
         ========================================================================= */}
      <section className="bg-[#121212] dark:bg-[#121413] text-white border-b border-[#262626] dark:border-[#3A413B] bg-dot-grid-dark py-24 relative overflow-hidden transition-colors">
        <div className="max-w-7xl mx-auto px-6 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-6 space-y-6">
              <span className="font-mono text-xs uppercase tracking-widest text-[#63F76B] block">
                04. EXPEDITION PHILOSOPHY
              </span>
              <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
                Go beyond the ordinary.
              </h2>
              <p className="text-sm sm:text-base text-[#A3A39E] dark:text-[#B3B8B2] leading-relaxed max-w-lg">
                We believe the most memorable travel happens where the roads end. TourTravel
                combines technical planning rigor with raw backcountry beauty so you can explore
                remote mountain peaks with full peace of mind.
              </p>

              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#262626] dark:border-[#272C28] font-mono">
                <div>
                  <span className="text-[10px] text-[#A3A39E] dark:text-[#8C938D] uppercase tracking-widest block">
                    SAFETY RATIO
                  </span>
                  <span className="text-xl font-bold text-[#63F76B]">1:8 MAX</span>
                </div>
                <div>
                  <span className="text-[10px] text-[#A3A39E] dark:text-[#8C938D] uppercase tracking-widest block">
                    GUIDE CERTIFICATION
                  </span>
                  <span className="text-xl font-bold text-white">WFR / AMGA</span>
                </div>
              </div>

              <div className="pt-4">
                <Link
                  to="/tours"
                  className="px-6 py-3.5 bg-[#63F76B] text-[#121212] dark:text-[#17251A] hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <span>EXPLORE EXPEDITIONS</span>
                  <ArrowRight className="w-4 h-4 text-[#121212] dark:text-[#17251A]" />
                </Link>
              </div>
            </div>

            {/* Right Framed Dark Telemetry Panel */}
            <div className="lg:col-span-6">
              <div className="border border-[#2C2C2C] dark:border-[#3A413B] bg-[#1A1A1A] dark:bg-[#1B201D] p-6 shadow-2xl transition-colors">
                <div className="flex items-center justify-between pb-3 border-b border-[#2C2C2C] dark:border-[#3A413B] font-mono text-xs text-[#A3A39E] mb-4">
                  <span>TELEMETRY_LOG · SYSTEM_CHECK</span>
                  <span className="text-[#63F76B]">● LIVE</span>
                </div>

                <div className="relative h-64 overflow-hidden border border-[#2C2C2C] dark:border-[#3A413B] mb-4 group">
                  <Link
                    to={`/tour/${rajasthanTour?.slug || 'the-royal-rajasthan-trail'}`}
                    className="block w-full h-full"
                  >
                    <img
                      src={getTourImageUrl(rajasthanTour?.imageCover, {
                        width: 1000,
                        height: 700,
                      })}
                      alt={rajasthanTour?.name || 'The Royal Rajasthan Trail Expedition'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                      onError={e =>
                        handleImageError(
                          e,
                          'cover',
                          rajasthanTour?.name || 'The Royal Rajasthan Trail'
                        )
                      }
                    />
                  </Link>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#121212] via-transparent to-transparent pointer-events-none" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between font-mono text-xs pointer-events-none">
                    <span className="font-bold text-white uppercase">
                      {rajasthanTour?.name || 'THE ROYAL RAJASTHAN TRAIL'}
                    </span>
                    <span className="text-[#63F76B] font-bold">
                      {rajasthanTour?.duration || 7} DAYS ·{' '}
                      {rajasthanTour?.difficulty?.toUpperCase() || 'EASY'}
                    </span>
                  </div>
                </div>

                <div className="font-mono text-xs text-[#A3A39E] dark:text-[#B3B8B2] space-y-1.5">
                  <div className="flex justify-between border-b border-[#242424] dark:border-[#272C28] pb-1">
                    <span>MAX GROUP CAPACITY</span>
                    <span className="text-white">
                      {rajasthanTour?.maxGroupSize
                        ? `${rajasthanTour.maxGroupSize} PEOPLE`
                        : '15 PEOPLE'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-[#242424] dark:border-[#272C28] pb-1">
                    <span>PERMIT PROCESSING</span>
                    <span className="text-[#63F76B]">INCLUDED</span>
                  </div>
                  <div className="flex justify-between pt-0.5">
                    <span>RESERVATION ENGINE</span>
                    <span className="text-white">INSTANT CONFIRMATION</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 05: CLOSING CALL TO ACTION
         ========================================================================= */}
      <section className="py-20 bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid text-center transition-colors">
        <div className="max-w-4xl mx-auto px-6 space-y-6">
          <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block">
            05. BEGIN YOUR EXPEDITION
          </span>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
            Ready to experience the backcountry?
          </h2>
          <p className="text-sm sm:text-base text-[#6B6B67] dark:text-[#B3B8B2] max-w-lg mx-auto leading-relaxed">
            Browse our catalog of verified departures or create an account to track your upcoming
            adventures.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/tours"
              className="px-6 py-3.5 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold inline-flex items-center gap-2 border border-[#121212] dark:border-[#63F76B] transition-colors"
            >
              <span>FIND YOUR TOUR</span>
              <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
            </Link>
            <Link
              to="/signup"
              className="px-6 py-3.5 bg-white dark:bg-[#202421] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F4F4F0] dark:hover:bg-[#272C28] font-mono text-xs uppercase tracking-wider font-semibold inline-flex items-center gap-2 border border-[#DEDED8] dark:border-[#3A413B] transition-colors"
            >
              CREATE ACCOUNT
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
