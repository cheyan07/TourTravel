import { Outlet } from 'react-router-dom';
import Header from '../navigation/Header';
import Footer from './Footer';
import Toast from '../ui/Toast';

export default function Layout() {
  return (
    <div className="flex flex-col min-h-screen bg-white dark:bg-[#171A18] text-[#141414] dark:text-[#F3F4F0] transition-colors duration-200">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <Toast />
    </div>
  );
}
