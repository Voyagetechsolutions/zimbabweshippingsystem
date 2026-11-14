
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { authNext, authTab, PASSWORD_HELP, validNewPassword } from '@/utils/authNavigation';
import { BookingNotice } from '@/components/booking/BookingFeedback';
import Logo from '@/components/Logo';
import { Mail, Lock, User, AlertCircle, ArrowLeft, Eye, EyeOff} from 'lucide-react';
import { generateCSRFToken, validateCSRFToken } from '@/utils/csrf';


const Auth = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(() => authTab(location.search));
  const [feedback, setFeedback] = useState('');
  const destination = authNext(location.search);
  const [csrfToken, setCsrfToken] = useState('');

  const navigate = useNavigate();
  const { session } = useAuth();

  useEffect(() => { setCsrfToken(generateCSRFToken()); }, []);
  useEffect(() => { setActiveTab(authTab(location.search)); setFeedback(''); }, [location.search]);
  const changeTab = (tab: string) => { setActiveTab(tab as 'login' | 'register'); setFeedback(''); };
  const showError = (message: string, field?: string) => {
    setFeedback(message);
    if (field) document.getElementById(field)?.focus();
  };
  const authFailure = (error: any) => {
    const message = String(error?.message || '');
    if (/invalid login credentials/i.test(message)) return 'Sign-in: the email or password is incorrect. Check both, or use Forgot Password.';
    if (/email not confirmed/i.test(message)) return 'Email verification: open the confirmation email and verify your address before signing in.';
    if (/rate|too many/i.test(message)) return 'Too many attempts: wait a few minutes, then try again.';
    if (/password/i.test(message)) return `Password: ${PASSWORD_HELP}`;
    return 'We could not complete this request. Check your connection and try again. If it continues, contact us for help.';
  };

  // Redirect user if they are already authenticated
  useEffect(() => {
    if (session) {
      navigate(destination, { replace: true });
    }
  }, [session, navigate, destination]);

  // Handle signup process
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();

    if (loading) return;
    if (!fullName.trim()) return showError('Full name: enter your name to create your account.', 'fullName');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return showError('Email address: enter a complete address, e.g. name@example.com.', 'register-email');
    if (!validNewPassword(password)) return showError(`Password: ${PASSWORD_HELP}`, 'register-password');
    setFeedback('');

    try {
      setLoading(true);

      // Sign-up user in Supabase - use default Supabase email service
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?${new URLSearchParams({ next: destination })}`,
        },
      });

      if (error) throw error;

      if (data.session) navigate(destination, { replace: true });
      else {
        setActiveTab('login');
        setPassword('');
        setFeedback('Check your email: open the confirmation link to finish creating your account. If you already have an account, sign in or use Forgot Password.');
      }
    } catch (error: any) {
      showError(authFailure(error));
    } finally {
      setLoading(false);
    }
  };

  // Handle sign-in process
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateCSRFToken(csrfToken)) {
      // Invalid or expired CSRF token
      const newToken = generateCSRFToken();
      setCsrfToken(newToken);

      showError('Your sign-in form expired. Please select Sign In again.');
      return;
    }

    if (loading) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return showError('Email address: enter a complete address, e.g. name@example.com.', 'email');
    if (!password) return showError('Password: enter your password, or use Forgot Password.', 'password');
    setFeedback('');

    try {
      setLoading(true);
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });

      if (error) throw error;

      navigate(destination, { replace: true });
    } catch (error: any) {
      showError(authFailure(error));
    } finally {
      setLoading(false);
    }
  };

  // Handle password reset
  const handlePasswordReset = async () => {
    if (loading) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return showError('Password reset: enter your email address above, then select Forgot Password.', 'email');
    setFeedback('');

    try {
      setLoading(true);
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin + '/reset-password',
      });

      if (error) throw error;

      setFeedback('Check your email: if an account exists for this address, you will receive a password-reset link. Open it in this browser.');
    } catch (error: any) {
      showError(authFailure(error));
    } finally {
      setLoading(false);
    }
  };

  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-gray-50 dark:bg-gray-900">
      <Link to="/" className="flex items-center text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 mb-4 sm:mb-0">
          <ArrowLeft className="h-4 w-4 mr-1" />
          <span>Back to Home</span>
        </Link>
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Logo className="mx-auto h-12 w-auto" />
          <h1 className="mt-6 text-3xl font-bold dark:text-white">Welcome to Zimbabwe Shipping</h1>
          <p className="mt-2 text-gray-600 dark:text-gray-400">Sign in to your account or create a new one</p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-8 rounded-lg shadow-md border border-gray-200 dark:border-gray-700">
          <BookingNotice message={feedback} />
          <Tabs value={activeTab} onValueChange={changeTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2 mb-8">
              <TabsTrigger value="login">Login</TabsTrigger>
              <TabsTrigger value="register">Register</TabsTrigger>
            </TabsList>

            <TabsContent value="login" className="space-y-4">
              <form onSubmit={handleSignIn} className="space-y-4">
                <input type="hidden" name="csrf_token" value={csrfToken} />
                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="name@example.com"
                      className="pl-10"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setFeedback(''); }}
                      required
                      autoComplete="email"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between">
                    <Label htmlFor="password">Password</Label>
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      disabled={loading}
                      className="text-sm text-zim-green hover:underline"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      className="pl-10"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setFeedback(''); }}
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={togglePasswordVisibility}
                      className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" className="w-full bg-zim-green hover:bg-zim-green/90" disabled={loading}>
                  {loading ? 'Signing In...' : 'Sign In'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="register" className="space-y-4">
              <form onSubmit={handleSignUp} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full Name</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="fullName"
                      type="text"
                      placeholder="John Doe"
                      className="pl-10"
                      value={fullName}
                      onChange={(e) => { setFullName(e.target.value); setFeedback(''); }}
                      required
                      autoComplete="name"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="register-email">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="register-email"
                      type="email"
                      placeholder="name@example.com"
                      className="pl-10"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setFeedback(''); }}
                      required
                      autoComplete="email"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="register-password">Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="register-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      className="pl-10"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setFeedback(''); }}
                      required
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={togglePasswordVisibility}
                      className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Must be at least 8 characters with uppercase, lowercase, number, and symbol.
                  </p>
                </div>

                <Button type="submit" className="w-full bg-zim-green hover:bg-zim-green/90" disabled={loading}>
                  {loading ? 'Creating Account...' : 'Create Account'}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          {activeTab === 'login' && (
            <div className="text-center mt-4 text-sm text-gray-600 dark:text-gray-400">
              <p>Don't have an account?{' '}
                <button
                  type="button"
                  onClick={() => changeTab('register')}
                  className="text-zim-green hover:underline"
                >
                  Sign up
                </button>
              </p>
            </div>
          )}
          {activeTab === 'register' && (
            <div className="text-center mt-4 text-sm text-gray-600 dark:text-gray-400">
              <p>Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => changeTab('login')}
                  className="text-zim-green hover:underline"
                >
                  Sign in
                </button>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Auth;
