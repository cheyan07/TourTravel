export default function TourCardSkeleton() {
  return (
    <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] flex flex-col justify-between">
      <div className="h-56 animate-shimmer border-b border-[#DEDED8] dark:border-[#3A413B]" />
      <div className="p-6 space-y-4">
        <div className="flex justify-between items-center">
          <div className="h-3 w-28 animate-shimmer" />
          <div className="h-3 w-10 animate-shimmer" />
        </div>
        <div className="h-6 w-3/4 animate-shimmer" />
        <div className="space-y-1.5">
          <div className="h-3 w-full animate-shimmer" />
          <div className="h-3 w-4/5 animate-shimmer" />
        </div>
        <div className="grid grid-cols-2 border-t border-b border-[#ECECE6] dark:border-[#2D332E] py-3 gap-2">
          <div className="h-6 animate-shimmer" />
          <div className="h-6 animate-shimmer" />
        </div>
        <div className="flex justify-between items-center pt-2">
          <div className="h-7 w-20 animate-shimmer" />
          <div className="h-8 w-24 animate-shimmer" />
        </div>
      </div>
    </div>
  );
}
