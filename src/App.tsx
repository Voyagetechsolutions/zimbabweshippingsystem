
import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { Toaster } from '@/components/ui/toaster';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { RoleProvider } from '@/contexts/RoleContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ShippingProvider } from '@/contexts/ShippingContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { RequireAuth, RequireAdmin, RedirectIfAuthenticated } from '@/components/RouteGuard';
import WebsiteAccess from '@/components/WebsiteAccess';
import ErrorBoundary from '@/components/ErrorBoundary';
import ScrollToTop from '@/components/ScrollToTop';
import ScrollToTopButton from '@/components/ScrollToTopButton';
import AIChatWidget from '@/components/AIChatWidget';
import ZimmyAnnouncement from '@/components/ZimmyAnnouncement';

// Lazy load pages for code splitting and better performance
const Index = lazy(() => import('@/pages/Index'));
const BookShipment = lazy(() => import('@/pages/BookShipment'));
const SimpleBooking = lazy(() => import('@/pages/SimpleBooking'));
const Track = lazy(() => import('@/pages/Track'));
const Pricing = lazy(() => import('@/pages/Pricing'));
const Services = lazy(() => import('@/pages/Services'));
const Contact = lazy(() => import('@/pages/Contact'));
const Auth = lazy(() => import('@/pages/Auth'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Account = lazy(() => import('@/pages/Account'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const AuthCallback = lazy(() => import('@/pages/AuthCallback'));
const AboutUs = lazy(() => import('@/pages/AboutUs'));
const FAQ = lazy(() => import('@/pages/FAQ'));
const Support = lazy(() => import('@/pages/Support'));
const Reviews = lazy(() => import('@/pages/Reviews'));
const Gallery = lazy(() => import('@/pages/Gallery'));
const NotFound = lazy(() => import('@/pages/NotFound'));
const CollectionSchedule = lazy(() => import('@/pages/CollectionSchedule'));
const ShippingGuidelines = lazy(() => import('@/pages/ShippingGuidelines'));
const PrivacyPolicy = lazy(() => import('@/pages/PrivacyPolicy'));
const PrivacyComplaint = lazy(() => import('@/pages/PrivacyComplaint'));
const BusinessInformation = lazy(() => import('@/pages/BusinessInformation'));
const TermsAndConditions = lazy(() => import('@/pages/TermsAndConditions'));
const ShipmentDetails = lazy(() => import('@/pages/ShipmentDetails'));
const GalleryAdmin = lazy(() => import('@/pages/GalleryAdmin'));
const AddressBook = lazy(() => import('@/pages/AddressBook'));
const ConfirmBooking = lazy(() => import('@/pages/ConfirmBooking'));
const Receipt = lazy(() => import('@/pages/Receipt'));
const QuoteSubmitted = lazy(() => import('@/pages/QuoteSubmitted'));
const PaymentSuccess = lazy(() => import('@/pages/PaymentSuccess'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const TaskManagement = lazy(() => import('@/pages/TaskManagement'));
const CustomQuoteRequest = lazy(() => import('@/pages/CustomQuoteRequest'));
const Links = lazy(() => import('@/pages/Links'));
const Feedback = lazy(() => import('@/pages/Feedback'));
const DeleteAccount = lazy(() => import('@/pages/DeleteAccount'));
const Reports = lazy(() => import('@/pages/Reports'));
const SuperAdminDashboard = lazy(() => import('@/pages/SuperAdminDashboard'));
const SetStaffPassword = lazy(() => import('@/pages/SetStaffPassword'));

const ShippingLanding = lazy(() => import('@/pages/ShippingLanding'));
const LoyaltyAdmin = lazy(() => import('@/pages/LoyaltyAdmin'));

const queryClient = new QueryClient();

function AppRoutes() {
  const { loading, user } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      </div>
    );
  }

  // Temporary-password staff must replace it before any website route renders.
  // This mirrors the staff app and prevents finance/admin access through the web.
  if (user?.user_metadata?.must_change_password) return <SetStaffPassword />;

  return (
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/auth" element={<RedirectIfAuthenticated><Auth /></RedirectIfAuthenticated>} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/track" element={<Track />} />
      <Route path="/reports" element={<Reports />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/uk-to-zimbabwe-shipping" element={<ShippingLanding />} />
      <Route path="/ireland-to-zimbabwe-shipping" element={<ShippingLanding />} />
      <Route path="/drum-shipping-to-zimbabwe" element={<ShippingLanding />} />
      <Route path="/terms" element={<Navigate replace to="/terms-and-conditions" />} />
      <Route path="/privacy" element={<Navigate replace to="/privacy-policy" />} />
      <Route path="/booking" element={<Navigate replace to="/book" />} />
      <Route path="/services" element={<Services />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/about" element={<AboutUs />} />
      <Route path="/about-us" element={<AboutUs />} />
      <Route path="/faq" element={<FAQ />} />
      <Route path="/support" element={<Support />} />
      <Route path="/reviews" element={<Reviews />} />
      <Route path="/gallery" element={<Gallery />} />
      <Route path="/collection-schedule" element={<CollectionSchedule />} />
      <Route path="/shipping-guidelines" element={<ShippingGuidelines />} />
      <Route path="/privacy-policy" element={<PrivacyPolicy />} />
      <Route path="/privacy-complaint" element={<PrivacyComplaint />} />
      <Route path="/business-information" element={<BusinessInformation />} />
      <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
      <Route path="/quote-submitted" element={<QuoteSubmitted />} />
      <Route path="/payment-success" element={<PaymentSuccess />} />
      <Route path="/custom-quote-request" element={<CustomQuoteRequest />} />
      <Route path="/links" element={<Links />} />
      <Route path="/feedback" element={<Feedback />} />
      <Route path="/delete-account" element={<DeleteAccount />} />
      <Route path="/book" element={<SimpleBooking />} />
      <Route path="/book-shipment" element={<BookShipment />} />
      <Route path="/admin/loyalty" element={<RequireAuth><LoyaltyAdmin /></RequireAuth>} />
      <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
        <Route path="/super-admin" element={<RequireAuth><SuperAdminDashboard /></RequireAuth>} />
      <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
      <Route path="/shipment/:id" element={<ShipmentDetails />} />
      <Route path="/admin/gallery" element={<RequireAdmin><GalleryAdmin /></RequireAdmin>} />
      <Route path="/address-book" element={<AddressBook />} />
      <Route path="/confirm-booking" element={<ConfirmBooking />} />
      <Route path="/receipt" element={<Receipt />} />
      <Route path="/receipt/:id" element={<Receipt />} />
      <Route path="/notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
      <Route path="/tasks" element={<RequireAuth><TaskManagement /></RequireAuth>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <div className="min-h-screen bg-background flex flex-col">
          <AuthProvider>
            <RoleProvider>
              <ThemeProvider>
                <ShippingProvider>
                  <TooltipProvider>
                    <Router>
                      <ScrollToTop />
                      <Suspense fallback={
                        <div className="min-h-screen flex items-center justify-center">
                          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                        </div>
                      }>
                        {/* Vercel Speed Insights - Monitors web vital metrics */}
                        <SpeedInsights />
                        <WebsiteAccess>
                          <AppRoutes />
                          <ScrollToTopButton />
                          <ZimmyAnnouncement />
                          <AIChatWidget />
                        </WebsiteAccess>
                      </Suspense>
                    </Router>
                  </TooltipProvider>
                </ShippingProvider>
              </ThemeProvider>
            </RoleProvider>
          </AuthProvider>
          <Toaster />
        </div>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
