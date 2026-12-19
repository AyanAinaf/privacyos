import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  DatabaseZap,
  ExternalLink,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldAlert,
  UserCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PrivacyOSLogoMark } from './DesignSystem';

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
}

const ADMIN_NAV: NavItem[] = [
  { label: 'Overview', to: '/admin', icon: LayoutDashboard },
  { label: 'Consent Management', to: '/admin/consents', icon: UserCheck },
  { label: 'Data Erasure', to: '/admin/erasure', icon: DatabaseZap },
  { label: 'Retention Policies', to: '/admin/retention', icon: Clock },
  { label: 'Breach Detection', to: '/admin/breach', icon: ShieldAlert },
  { label: 'Audit Logs', to: '/admin/audit', icon: FileCheck2 },
];

export function WorkspaceLayout({
  title,
  breadcrumb,
  action,
  children,
}: {
  title: string;
  breadcrumb: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      menuBtnRef.current?.focus();
    };
  }, [mobileOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const isActive = (to: string) => {
    if (to === '/admin') return location.pathname === '/admin';
    return location.pathname.startsWith(to);
  };

  const renderSidebarInner = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed;
    return (
      <div className={`flex h-full flex-col justify-between bg-[#17645F] text-[#FFFCF8]/85 ${isMobile ? 'safe-area-drawer' : ''}`}>
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Brand header */}
          <div
            className={`flex h-16 shrink-0 items-center border-b border-[#FFFCF8]/12 ${
              isCollapsed ? 'justify-center px-3' : 'justify-between px-5'
            }`}
          >
            <Link
              to="/admin"
              className="flex items-center gap-2.5 overflow-hidden whitespace-nowrap"
              title="PrivacyOS"
            >
              <PrivacyOSLogoMark className="h-8 w-8" inverted />
              {!isCollapsed ? (
                <div className="min-w-0">
                  <span className="font-editorial block text-lg leading-none tracking-tight text-[#FFFCF8]">
                    PrivacyOS
                  </span>
                </div>
              ) : null}
            </Link>
            {isMobile ? (
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setMobileOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#FFFCF8]/85 hover:bg-[#FFFCF8]/10 hover:text-[#FFFCF8] cursor-pointer"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            ) : null}
          </div>

          {/* Nav links */}
          <nav
            className="sidebar-scroll flex-1 overflow-y-auto px-3 py-6"
            aria-label="Governance Console navigation"
          >
            {!isCollapsed ? (
              <p className="mb-2.5 px-3 text-[11px] font-semibold text-[#FFFCF8]/60">
                Governance Console
              </p>
            ) : null}
            <ul className="space-y-1">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.to);
                return (
                  <li key={item.to} className="group relative">
                    <Link
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      title={isCollapsed ? item.label : undefined}
                      className={`relative flex items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        isCollapsed ? 'justify-center' : 'gap-3'
                      } ${
                        active
                          ? 'text-[#FFFCF8]'
                          : 'text-[#FFFCF8]/75 hover:bg-[#FFFCF8]/8 hover:text-[#FFFCF8]'
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId={isMobile ? 'mobileActiveNav' : 'desktopActiveNav'}
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-[#0F4642] border border-[#FFFCF8]/15"
                        />
                      ) : null}
                      <Icon
                        className={`relative z-10 h-4.5 w-4.5 shrink-0 ${
                          active ? 'text-[#FE6845]' : 'text-[#FFFCF8]/70'
                        }`}
                      />
                      {!isCollapsed ? <span className="relative z-10 truncate">{item.label}</span> : null}
                    </Link>
                    {isCollapsed ? (
                      <span className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 hidden -translate-y-1/2 rounded-lg bg-[#0F4642] px-2.5 py-1.5 text-xs font-medium text-[#FFFCF8] shadow-lg border border-[#FFFCF8]/15 group-hover:block whitespace-nowrap">
                        {item.label}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            <div className="mt-7 border-t border-[#FFFCF8]/12 pt-5">
              {!isCollapsed ? (
                <p className="mb-2.5 px-3 text-[11px] font-semibold text-[#FFFCF8]/60">
                  Subject Experience
                </p>
              ) : null}
              <div className="group relative">
                <Link
                  to="/portal"
                  onClick={() => setMobileOpen(false)}
                  title={isCollapsed ? 'Individual Privacy Portal' : undefined}
                  className={`flex items-center rounded-xl px-3 py-2.5 text-sm font-medium text-[#FFFCF8]/85 transition-colors hover:bg-[#FFFCF8]/8 hover:text-[#FFFCF8] whitespace-nowrap ${
                    isCollapsed ? 'justify-center' : 'justify-between gap-2'
                  }`}
                >
                  <span className={`flex items-center ${isCollapsed ? '' : 'gap-3'}`}>
                    <UserCircle2 className="h-4.5 w-4.5 shrink-0 text-[#FE6845]" />
                    {!isCollapsed ? <span className="truncate">Privacy Portal</span> : null}
                  </span>
                  {!isCollapsed ? <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#FFFCF8]/55" /> : null}
                </Link>
                {isCollapsed ? (
                  <span className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 hidden -translate-y-1/2 rounded-lg bg-[#0F4642] px-2.5 py-1.5 text-xs font-medium text-[#FFFCF8] shadow-lg border border-[#FFFCF8]/15 group-hover:block whitespace-nowrap">
                    Individual Privacy Portal
                  </span>
                ) : null}
              </div>
            </div>
          </nav>
        </div>

        {/* Profile & collapse footer */}
        <div className="border-t border-[#FFFCF8]/12 p-3">
          {!isCollapsed ? (
            <div className="mb-2.5 flex items-center gap-3 rounded-xl bg-[#0F4642]/75 px-3 py-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FE6845] text-xs font-bold text-[#202B29]">
                {user?.name?.slice(0, 2).toUpperCase() || 'PO'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#FFFCF8]">{user?.name}</p>
                <p className="truncate text-[11px] text-[#FFFCF8]/70">
                  {user?.role === 'ADMIN' ? 'Administrator' : user?.userId}
                </p>
              </div>
            </div>
          ) : null}

          <div className={`flex gap-1.5 ${isCollapsed ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={handleLogout}
              title={isCollapsed ? 'Sign out' : undefined}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#FFFCF8]/18 bg-[#FFFCF8]/6 px-3 py-2 text-xs font-medium text-[#FFFCF8] transition-colors hover:bg-[#FFFCF8]/12 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              {!isCollapsed ? <span>Logout</span> : null}
            </button>
            {!isMobile ? (
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                className="flex items-center justify-center rounded-xl border border-[#FFFCF8]/18 bg-[#FFFCF8]/6 px-2.5 py-2 text-[#FFFCF8]/80 transition-colors hover:bg-[#FFFCF8]/12 hover:text-[#FFFCF8] cursor-pointer"
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F3EEE8] text-[#202B29]">
      {/* Desktop collapsible deep teal sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 264 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="hidden shrink-0 lg:block"
      >
        <div className="sticky top-0 h-screen">{renderSidebarInner(false)}</div>
      </motion.aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#0F4642]/55 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-50 h-full w-72 max-w-[86vw] shadow-2xl"
            >
              {renderSidebarInner(true)}
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      {/* Main warm ivory viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="safe-area-header sticky top-0 z-20 flex min-h-[3.5rem] items-center justify-between gap-2 border-b border-[#E4DDD4] bg-[#F3EEE8]/92 px-3 backdrop-blur-md sm:h-16 sm:gap-4 sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              ref={menuBtnRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#202B29] transition-colors hover:bg-[#ECE5DC] lg:hidden cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-medium text-[#777B75] sm:text-[11px]">{breadcrumb}</p>
              <h1 className="font-editorial truncate text-lg leading-tight text-[#202B29] sm:text-xl">
                {title}
              </h1>
            </div>
          </div>
          {action ? <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{action}</div> : null}
        </header>

        <main className="safe-area-main min-w-0 flex-1 px-3.5 py-5 sm:px-6 sm:py-7 lg:px-10 lg:py-8">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto min-w-0 max-w-[1360px]"
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
