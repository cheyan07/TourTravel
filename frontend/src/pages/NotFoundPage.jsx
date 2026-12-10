import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Compass, ArrowLeft, ArrowRight } from 'lucide-react';

export default function NotFoundPage() {
  useEffect(() => {
    document.title = '404 Off The Trail — TourTravel';
  }, []);

  return (
    <div className="min-h-[80vh] bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid flex items-center justify-center px-6 py-16 transition-colors duration-200">
      <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-10 md:p-14 max-w-lg w-full text-center shadow-xs font-mono transition-colors">
        <div className="w-12 h-12 bg-[#121212] dark:bg-[#171A18] border border-transparent dark:border-[#3A413B] text-[#63F76B] flex items-center justify-center mx-auto mb-6">
          <Compass className="w-6 h-6" />
        </div>
        <span className="text-[11px] font-bold uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] mb-2 block">
          ERROR 404 · WAYPOINT UNREACHABLE
        </span>
        <h1 className="text-3xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight mb-3 font-sans">
          Off the Beaten Path
        </h1>
        <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-8 leading-relaxed font-sans max-w-sm mx-auto">
          The requested coordinate or trail does not exist on our map servers. Let's redirect you
          back to active routes.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>RETURN HOME</span>
          </Link>
          <Link
            to="/tours"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-white dark:bg-[#202421] hover:bg-[#FAFAF8] dark:hover:bg-[#272C28] text-[#121212] dark:text-[#F3F4F0] text-xs font-bold uppercase tracking-wider border border-[#DEDED8] dark:border-[#3A413B] transition-colors"
          >
            <span>BROWSE CATALOG</span>
            <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
          </Link>
        </div>
      </div>
    </div>
  );
}
