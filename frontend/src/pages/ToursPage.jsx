import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, RotateCcw, AlertCircle, Filter } from 'lucide-react';
import { tourService } from '../services/api';
import { formatRateLimitErrorMessage } from '../utils/rateLimitHelper';
import TourCard from '../components/tours/TourCard';
import TourCardSkeleton from '../components/tours/TourCardSkeleton';

export default function ToursPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [allTours, setAllTours] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filter states
  const [difficulty, setDifficulty] = useState(searchParams.get('difficulty') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || '-ratingsAverage');
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('price[lte]') || '');
  const [sliderMaxPrice, setSliderMaxPrice] = useState(searchParams.get('price[lte]') || '');
  const [showFilters, setShowFilters] = useState(false);
  const priceDebounceRef = useRef(null);

  const fetchTours = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (sort) params.sort = sort;
      if (difficulty) params.difficulty = difficulty;
      if (maxPrice) params['price[lte]'] = maxPrice;

      const response = await tourService.getAll(params);
      const data = response.data?.data || response.data || [];
      setAllTours(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(formatRateLimitErrorMessage(err, 'Failed to load tours.'));
    } finally {
      setLoading(false);
    }
  }, [difficulty, sort, maxPrice]);

  useEffect(() => {
    document.title = 'Explore Expeditions — TourTravel';
    fetchTours();
  }, [fetchTours]);

  const tours = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return allTours;
    return allTours.filter(
      t =>
        t.name?.toLowerCase().includes(query) ||
        t.summary?.toLowerCase().includes(query) ||
        t.startLocation?.description?.toLowerCase().includes(query)
    );
  }, [allTours, searchQuery]);

  const totalResults = tours.length;

  const applyFilters = (newDiff, newSort, newPrice, newQuery) => {
    const params = new URLSearchParams();
    if (newDiff) params.set('difficulty', newDiff);
    if (newSort) params.set('sort', newSort);
    if (newPrice) params.set('price[lte]', newPrice);
    if (newQuery) params.set('q', newQuery);
    setSearchParams(params);
  };

  const handleDifficultyChange = val => {
    setDifficulty(val);
    applyFilters(val, sort, maxPrice, searchQuery);
  };

  const handleSortChange = val => {
    setSort(val);
    applyFilters(difficulty, val, maxPrice, searchQuery);
  };

  useEffect(() => {
    return () => {
      if (priceDebounceRef.current) clearTimeout(priceDebounceRef.current);
    };
  }, []);

  const handlePriceChange = val => {
    setSliderMaxPrice(val);
    if (priceDebounceRef.current) clearTimeout(priceDebounceRef.current);
    priceDebounceRef.current = setTimeout(() => {
      setMaxPrice(val);
      applyFilters(difficulty, sort, val, searchQuery);
    }, 300);
  };

  const handleSearchSubmit = e => {
    e.preventDefault();
    applyFilters(difficulty, sort, maxPrice, searchQuery);
  };

  const handleResetFilters = () => {
    if (priceDebounceRef.current) clearTimeout(priceDebounceRef.current);
    setDifficulty('');
    setSort('-ratingsAverage');
    setSearchQuery('');
    setMaxPrice('');
    setSliderMaxPrice('');
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters = difficulty || maxPrice || searchQuery || sort !== '-ratingsAverage';

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid py-12 md:py-16 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-6">
        {/* Header */}
        <div className="mb-10 pb-6 border-b border-[#DEDED8] dark:border-[#3A413B]">
          <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2">
            01. EXPEDITION DISCOVERY
          </span>
          <h1 className="text-3xl md:text-5xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
            Explore All Expeditions
          </h1>
          <p className="text-[#6B6B67] dark:text-[#B3B8B2] text-sm md:text-base mt-2 max-w-2xl font-sans leading-relaxed">
            From high-altitude Himalayan ascents in Ladakh to Rajasthan desert trails and Kerala
            backwaters, browse certified departures with transparent pricing and instant booking.
          </p>
        </div>

        {/* Toolbar */}
        <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5 mb-8 shadow-xs transition-colors">
          <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
            {/* Search Input */}
            <form onSubmit={handleSearchSubmit} className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B6B67] dark:text-[#8C938D]" />
              <input
                type="text"
                placeholder="Search by tour name, region, or summary..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-xs font-mono border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
              />
            </form>

            {/* Filter Toggle & Sort Dropdown */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowFilters(!showFilters)}
                className={`flex items-center gap-2 px-4 py-2 font-mono text-xs uppercase tracking-wider font-semibold border transition-colors ${
                  showFilters || hasActiveFilters
                    ? 'border-[#121212] dark:border-[#63F76B] bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A]'
                    : 'border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#FAFAF8] dark:hover:bg-[#272C28]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#63F76B] dark:text-[#17251A]" />
                <span>FILTERS</span>
                {hasActiveFilters && (
                  <span className="w-1.5 h-1.5 bg-[#63F76B] dark:bg-[#17251A]" />
                )}
              </button>

              <select
                value={sort}
                onChange={e => handleSortChange(e.target.value)}
                className="px-3.5 py-2 font-mono text-xs border border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421] text-[#121212] dark:text-[#F3F4F0] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] transition-colors"
              >
                <option value="-ratingsAverage">SORT: TOP RATED</option>
                <option value="price">PRICE: LOW TO HIGH</option>
                <option value="-price">PRICE: HIGH TO LOW</option>
                <option value="duration">DURATION: SHORTEST</option>
                <option value="-duration">DURATION: LONGEST</option>
              </select>
            </div>
          </div>

          {/* Expandable Technical Filter Panel */}
          {showFilters && (
            <div className="mt-5 pt-5 border-t border-[#ECECE6] dark:border-[#3A413B] grid grid-cols-1 sm:grid-cols-3 gap-6 animate-fade-in font-mono">
              {/* Difficulty */}
              <div>
                <label className="block text-[10px] uppercase text-[#6B6B67] dark:text-[#8C938D] tracking-widest mb-2 font-bold">
                  DIFFICULTY RATING
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {['', 'easy', 'medium', 'difficult'].map(lvl => (
                    <button
                      key={lvl || 'all'}
                      type="button"
                      onClick={() => handleDifficultyChange(lvl)}
                      className={`px-3 py-1 text-xs uppercase tracking-wider border font-bold transition-colors ${
                        difficulty === lvl
                          ? 'bg-[#121212] dark:bg-[#63F76B] text-[#63F76B] dark:text-[#17251A] border-[#121212] dark:border-[#63F76B]'
                          : 'bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] border-[#DEDED8] dark:border-[#3A413B] hover:border-[#121212] dark:hover:border-[#63F76B]'
                      }`}
                    >
                      {lvl || 'ALL'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Price Filter */}
              <div>
                <label className="block text-[10px] uppercase text-[#6B6B67] dark:text-[#8C938D] tracking-widest mb-2 font-bold">
                  MAX BUDGET{' '}
                  {sliderMaxPrice
                    ? `(₹${Number(sliderMaxPrice).toLocaleString('en-IN')})`
                    : '(ANY)'}
                </label>
                <input
                  type="range"
                  min="5000"
                  max="35000"
                  step="1000"
                  value={sliderMaxPrice || 35000}
                  onChange={e =>
                    handlePriceChange(e.target.value === '35000' ? '' : e.target.value)
                  }
                  className="w-full accent-[#121212] dark:accent-[#63F76B] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#6B6B67] dark:text-[#8C938D] mt-1">
                  <span>₹5,000</span>
                  <span>₹20,000</span>
                  <span>₹35,000+</span>
                </div>
              </div>

              {/* Reset Filter Button */}
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  disabled={!hasActiveFilters}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-mono uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] disabled:opacity-30 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  RESET ALL FILTERS
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Counter Row */}
        <div className="flex items-center justify-between mb-6 font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
          <span>
            {loading
              ? 'SEARCHING TRAIL REPOSITORY...'
              : `SHOWING ${totalResults} ${totalResults === 1 ? 'EXPEDITION' : 'EXPEDITIONS'}`}
          </span>
          {hasActiveFilters && !loading && (
            <span className="text-[10px] bg-[#121212] dark:bg-[#63F76B] text-[#63F76B] dark:text-[#17251A] px-2 py-0.5 font-bold uppercase">
              FILTER ACTIVE
            </span>
          )}
        </div>

        {/* Error Alert */}
        {error && (
          <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 p-4 mb-8 flex items-center justify-between font-mono text-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              <span>{error}</span>
            </div>
            <button onClick={fetchTours} className="underline font-bold">
              RETRY
            </button>
          </div>
        )}

        {/* Skeletons */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <TourCardSkeleton key={i} />
            ))}
          </div>
        )}

        {/* Tours Grid */}
        {!loading && tours.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tours.map((tour, index) => (
              <TourCard key={tour._id || tour.id} tour={tour} index={index} />
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && tours.length === 0 && !error && (
          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-12 text-center max-w-md mx-auto my-12 transition-colors">
            <Filter className="w-8 h-8 text-[#6B6B67] dark:text-[#8C938D] mx-auto mb-3" />
            <h3 className="font-bold text-base text-[#121212] dark:text-[#F3F4F0] mb-1 uppercase font-mono">
              NO EXPEDITIONS FOUND
            </h3>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-6 font-sans">
              No tours matched your active filter or search criteria.
            </p>
            <button
              onClick={handleResetFilters}
              className="px-5 py-2.5 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-semibold transition-colors"
            >
              CLEAR ALL FILTERS
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
