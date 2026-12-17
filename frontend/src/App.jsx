import { Coffee as UICoffee, KeyRound as UIKeyRound, Radio as UIRadio } from "lucide-react";
import { Coffee, Eye, EyeOff } from "lucide-react";
import { useState, useEffect, lazy, Suspense } from "react";
import { Toaster, toast } from "react-hot-toast";
import AppShell from "./components/AppShell";
import { Button, EmptyState, Field, IconButton, Input, Panel, Skeleton, Tabs } from "./components/UI";
import Dashboard from "./pages/Dashboard";
import { getDashboard, getOrders, getAuthStatus, registerUser, loginAdmin, verifyToken, getSettings, updateSettings, changePassword, testSwipeConnection, clearApiCache } from "./api";

const Inventory = lazy(() => import("./pages/Inventory"));
const StockLog = lazy(() => import("./pages/StockLog"));
const Suppliers = lazy(() => import("./pages/Suppliers"));
const Reports = lazy(() => import("./pages/Reports"));
const MenuManagement = lazy(() => import("./pages/MenuManagement"));
const Orders = lazy(() => import("./pages/Orders"));
const Tables = lazy(() => import("./pages/Tables"));
const POS = lazy(() => import("./pages/POS"));
const Revenue = lazy(() => import("./pages/Revenue"));
const Customers = lazy(() => import("./pages/Customers"));
const CustomerMenu = lazy(() => import("./pages/CustomerMenu"));

function Settings({ settings, onSettingsChange }) {
  const [cafeName, setCafeName] = useState(settings?.name || "");
  const [currencySymbol, setCurrencySymbol] = useState(settings?.currency_symbol || "₹");
  const [upiId, setUpiId] = useState(settings?.upi_id || "merchant@upi");
  const [swipeTerminalIp, setSwipeTerminalIp] = useState(settings?.swipe_terminal_ip || "192.168.1.100");
  const [swipeTerminalPort, setSwipeTerminalPort] = useState(settings?.swipe_terminal_port || 8080);
  const [swipeTerminalType, setSwipeTerminalType] = useState(settings?.swipe_terminal_type || "simulated");
  const [upiIntegrationType, setUpiIntegrationType] = useState(settings?.upi_integration_type || "p2p");
  const [razorpayKeyId, setRazorpayKeyId] = useState(settings?.razorpay_key_id || "");
  const [razorpayKeySecret, setRazorpayKeySecret] = useState(settings?.razorpay_key_secret || "");
  const [theme, setTheme] = useState(settings?.theme || "dark");
  const [navLayout, setNavLayout] = useState(settings?.nav_layout || "top");

  const [updatingDetails, setUpdatingDetails] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);

  useEffect(() => {
    if (settings) {
      setCafeName(settings.name || "");
      setCurrencySymbol(settings.currency_symbol || "₹");
      setUpiId(settings.upi_id || "merchant@upi");
      setSwipeTerminalIp(settings.swipe_terminal_ip || "192.168.1.100");
      setSwipeTerminalPort(settings.swipe_terminal_port || 8080);
      setSwipeTerminalType(settings.swipe_terminal_type || "simulated");
      setUpiIntegrationType(settings.upi_integration_type || "p2p");
      setRazorpayKeyId(settings.razorpay_key_id || "");
      setRazorpayKeySecret(settings.razorpay_key_secret || "");
      setTheme(settings.theme || "dark");
      setNavLayout(settings.nav_layout || "top");
    }
  }, [settings]);

  const handleUpdateDetails = async (e) => {
    e.preventDefault();
    if (!cafeName.trim()) {
      return toast.error("Café Name cannot be empty");
    }
    setUpdatingDetails(true);
    try {
      await updateSettings({
        name: cafeName,
        currency_symbol: currencySymbol,
        upi_id: upiId,
        swipe_terminal_ip: swipeTerminalIp,
        swipe_terminal_port: parseInt(swipeTerminalPort),
        swipe_terminal_type: swipeTerminalType,
        upi_integration_type: upiIntegrationType,
        razorpay_key_id: razorpayKeyId,
        razorpay_key_secret: razorpayKeySecret,
        theme: theme,
        nav_layout: navLayout
      });
      toast.success("Café details updated!");
      if (onSettingsChange) onSettingsChange();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update café details");
    } finally {
      setUpdatingDetails(false);
    }
  };

  const handleTestConnection = async () => {
    if (!swipeTerminalIp.trim()) {
      return toast.error("Terminal IP address is required");
    }
    setTestingConnection(true);
    try {
      const res = await testSwipeConnection({
        swipe_terminal_ip: swipeTerminalIp,
        swipe_terminal_port: parseInt(swipeTerminalPort)
      });
      if (res.connected) {
        toast.success(res.message);
      } else {
        toast.error(res.message || "Failed to reach swipe terminal");
      }
    } catch (err) {
      toast.error("Terminal connection test failed.");
    } finally {
      setTestingConnection(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!oldPassword) return toast.error("Old password is required");
    if (!newPassword) return toast.error("New password is required");
    if (newPassword.length < 4) return toast.error("New password must be at least 4 characters long");
    if (newPassword !== confirmPassword) return toast.error("Passwords do not match");

    setUpdatingPassword(true);
    try {
      await changePassword(oldPassword, newPassword);
      toast.success("Password changed successfully!");
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Incorrect old password");
    } finally {
      setUpdatingPassword(false);
    }
  };

  const currencyOptions = [
    { label: "INR (₹)", value: "₹" },
    { label: "USD ($)", value: "$" },
    { label: "EUR (€)", value: "€" },
    { label: "GBP (£)", value: "£" },
    { label: "JPY (¥)", value: "¥" },
    { label: "AUD (A$)", value: "A$" },
    { label: "CAD (C$)", value: "C$" },
  ];

  const terminalOptions = [
    { label: "Simulated Terminal (Demo/Mock)", value: "simulated" },
    { label: "PineLabs TCP/IP Terminal", value: "pinelabs" },
    { label: "Mswipe Local POS API", value: "mswipe" },
  ];

  return (
    <div className="page-pad" style={{ overflowY: "auto", height: "100%", background: "var(--bg-app)", display: "flex", flexDirection: "column", gap: 32 }}>
      <div className="settings-grid">
        
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          {/* Café Details Form */}
          <div style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-color)",
            borderRadius: 8,
            padding: 28,

          }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
              <span><UICoffee aria-hidden="true" /></span> Café Profile
            </h3>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 24 }}>Update your café identity and currency system.</p>
            
            <form onSubmit={handleUpdateDetails} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Café Name</label>
                <input aria-label="BrewStock Cafe"
                  type="text"
                  value={cafeName}
                  onChange={e => setCafeName(e.target.value)}
                  placeholder="BrewStock Cafe"
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: 10,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    fontSize: 14,
                    outline: "none"
                  }}
                />
              </div>
              
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Currency Symbol</label>
                <select
                  value={currencySymbol}
                  onChange={e => setCurrencySymbol(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: 10,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    fontSize: 14,
                    outline: "none",
                    cursor: "pointer"
                  }}
                >
                  {currencyOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Application Theme</label>
                <select
                  value={theme}
                  onChange={e => setTheme(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: 10,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    fontSize: 14,
                    outline: "none",
                    cursor: "pointer"
                  }}
                >
                  <option value="dark">Dark Theme (Aesthetic Charcoal)</option>
                  <option value="light">Light Theme (Sleek Clean)</option>
                  <option value="emerald">Emerald Theme (Forest Green)</option>
                  <option value="midnight">Midnight Theme (Sapphire Blue)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Navigation Bar Layout Style</label>
                <select
                  value={navLayout}
                  onChange={e => setNavLayout(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: 10,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    fontSize: 14,
                    outline: "none",
                    cursor: "pointer"
                  }}
                >
                  <option value="top">Top Centered Navbar (Default - Floating Cylinder Frame)</option>
                  <option value="sidebar">Side Navigation Bar (Classic Left Sidebar)</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={updatingDetails}
                style={{
                  background: "var(--accent-color)",
                  color: "var(--accent-ink)",
                  border: "none",
                  padding: "12px 20px",
                  borderRadius: 10,
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: "pointer",
                  transition: "all 0.2s",
                  alignSelf: "flex-start",

                }}
              >
                {updatingDetails ? "Saving..." : "Save Profile Details"}
              </button>
            </form>
          </div>

          {/* External Payment Integrations */}
          <div style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-color)",
            borderRadius: 8,
            padding: 28,

          }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
              <span><UIRadio aria-hidden="true" /></span> External Payment Integrations
            </h3>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 24 }}>Setup external swipe terminals and customer scan UPI VPA.</p>
            
            <form onSubmit={handleUpdateDetails} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>UPI Integration Type</label>
                <select
                  value={upiIntegrationType}
                  onChange={e => setUpiIntegrationType(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: 10,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    fontSize: 14,
                    outline: "none",
                    cursor: "pointer"
                  }}
                >
                  <option value="p2p">Direct P2P QR Code (Manual Confirm - Free)</option>
                  <option value="razorpay">Razorpay Gateway QR Code (Auto Confirm)</option>
                </select>
              </div>

              {upiIntegrationType === "p2p" ? (
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>UPI ID / VPA (For Dynamic QR Codes)</label>
                  <input aria-label="merchant@upi"
                    type="text"
                    value={upiId}
                    onChange={e => setUpiId(e.target.value)}
                    placeholder="merchant@upi"
                    style={{
                      width: "100%",
                      padding: "11px 16px",
                      borderRadius: 10,
                      border: "1px solid var(--border-color)",
                      background: "var(--bg-input)",
                      color: "var(--text-primary)",
                      fontSize: 14,
                      outline: "none"
                    }}
                  />
                </div>
              ) : (
                <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Razorpay Key ID</label>
                    <input aria-label="rzp_live_"
                      type="text"
                      value={razorpayKeyId}
                      onChange={e => setRazorpayKeyId(e.target.value)}
                      placeholder="rzp_live_..."
                      style={{
                        width: "100%",
                        padding: "11px 16px",
                        borderRadius: 10,
                        border: "1px solid var(--border-color)",
                        background: "var(--bg-input)",
                        color: "var(--text-primary)",
                        fontSize: 14,
                        outline: "none",
                        boxSizing: "border-box"
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Razorpay Key Secret</label>
                    <input aria-label="••••••••"
                      type="password"
                      value={razorpayKeySecret}
                      onChange={e => setRazorpayKeySecret(e.target.value)}
                      placeholder="••••••••"
                      style={{
                        width: "100%",
                        padding: "11px 16px",
                        borderRadius: 10,
                        border: "1px solid var(--border-color)",
                        background: "var(--bg-input)",
                        color: "var(--text-primary)",
                        fontSize: 14,
                        outline: "none",
                        boxSizing: "border-box"
                      }}
                    />
                  </div>
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Terminal Integration Mode</label>
                <select
                  value={swipeTerminalType}
                  onChange={e => setSwipeTerminalType(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: 10,
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    fontSize: 14,
                    outline: "none",
                    cursor: "pointer"
                  }}
                >
                  {terminalOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              {swipeTerminalType !== "simulated" && (
                <div className="form-grid" style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Swipe Terminal IP</label>
                    <input aria-label="192.168.1.100"
                      type="text"
                      value={swipeTerminalIp}
                      onChange={e => setSwipeTerminalIp(e.target.value)}
                      placeholder="192.168.1.100"
                      style={{
                        width: "100%",
                        padding: "11px 16px",
                        borderRadius: 10,
                        border: "1px solid var(--border-color)",
                        background: "var(--bg-input)",
                        color: "var(--text-primary)",
                        fontSize: 14,
                        outline: "none",
                        boxSizing: "border-box"
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Port</label>
                    <input aria-label="8080"
                      type="number"
                      value={swipeTerminalPort}
                      onChange={e => setSwipeTerminalPort(e.target.value)}
                      placeholder="8080"
                      style={{
                        width: "100%",
                        padding: "11px 16px",
                        borderRadius: 10,
                        border: "1px solid var(--border-color)",
                        background: "var(--bg-input)",
                        color: "var(--text-primary)",
                        fontSize: 14,
                        outline: "none",
                        boxSizing: "border-box"
                      }}
                    />
                  </div>
                </div>
              )}

              <div style={{ display: "flex", gap: 12, marginTop: 4 }}>
                <button
                  type="submit"
                  disabled={updatingDetails}
                  style={{
                    background: "var(--accent-color)",
                    color: "var(--accent-ink)",
                    border: "none",
                    padding: "12px 20px",
                    borderRadius: 10,
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: "pointer",
                    transition: "all 0.2s",

                  }}
                >
                  {updatingDetails ? "Saving..." : "Save Payment Settings"}
                </button>

                {swipeTerminalType !== "simulated" && (
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testingConnection}
                    style={{
                      background: "transparent",
                      color: "var(--text-secondary)",
                      border: "1px solid var(--border-color)",
                      padding: "12px 20px",
                      borderRadius: 10,
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: "pointer",
                      transition: "all 0.2s"
                    }}
                  >
                    {testingConnection ? "Testing..." : "Test Connection"}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* Change Password Form */}
        <div style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-color)",
          borderRadius: 8,
          padding: 28,

        }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
            <span><UIKeyRound aria-hidden="true" /></span> Security Settings
          </h3>
          <p style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 24 }}>Update your portal login password.</p>
          
          <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Old Password</label>
              <input aria-label="••••••••"
                type="password"
                placeholder="••••••••"
                value={oldPassword}
                onChange={e => setOldPassword(e.target.value)}
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  borderRadius: 10,
                  border: "1px solid var(--border-color)",
                  background: "var(--bg-input)",
                  color: "var(--text-primary)",
                  fontSize: 14,
                  outline: "none"
                }}
              />
            </div>
            
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>New Password</label>
              <input aria-label="••••••••"
                type="password"
                placeholder="••••••••"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  borderRadius: 10,
                  border: "1px solid var(--border-color)",
                  background: "var(--bg-input)",
                  color: "var(--text-primary)",
                  fontSize: 14,
                  outline: "none"
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Confirm New Password</label>
              <input aria-label="••••••••"
                type="password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                style={{
                  width: "100%",
                  padding: "11px 16px",
                  borderRadius: 10,
                  border: "1px solid var(--border-color)",
                  background: "var(--bg-input)",
                  color: "var(--text-primary)",
                  fontSize: 14,
                  outline: "none"
                }}
              />
            </div>

            <button
              type="submit"
              disabled={updatingPassword}
              style={{
                background: "var(--accent-color)",
                color: "var(--accent-ink)",
                border: "none",
                padding: "12px 20px",
                borderRadius: 10,
                fontWeight: 700,
                fontSize: 14,
                cursor: "pointer",
                transition: "all 0.2s",
                alignSelf: "flex-start",

              }}
            >
              {updatingPassword ? "Changing..." : "Change Password"}
            </button>
          </form>
        </div>

      </div>
    </div>
  );
}

function AuthScreen({ onLoginSuccess }) {
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [hasUsers, setHasUsers] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [cafeName, setCafeName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getAuthStatus()
      .then((res) => {
        if (res && res.has_users === false) {
          setHasUsers(false);
          setMode("register");
        } else {
          setHasUsers(true);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === "register") {
      if (!name.trim()) return toast.error("Please enter your name");
      if (!email.trim() || email.trim().length < 3) return toast.error("Please enter a valid email or username");
      if (!password || password.length < 4) return toast.error("Password must be at least 4 characters");
      if (password !== confirmPassword) return toast.error("Passwords do not match");
    } else {
      if (!password.trim()) return toast.error("Please enter your password");
      if (hasUsers && !email.trim()) return toast.error("Please enter your email or username");
    }

    setLoading(true);
    try {
      const res = mode === "register"
        ? await registerUser({
            name: name.trim(),
            email: email.trim(),
            password,
            cafe_name: cafeName.trim() || null,
          })
        : await loginAdmin({
            email: email.trim() || undefined,
            password,
          });

      localStorage.setItem("admin-token", res.token);
      if (res.user) {
        localStorage.setItem("admin-user", JSON.stringify(res.user));
      }
      onLoginSuccess(res.token, res.user || null);
      toast.success(
        mode === "register"
          ? `Account created! Welcome, ${res.user?.name || name}!`
          : `Welcome back, ${res.user?.name || "Admin"}!`
      );
    } catch (err) {
      const response = err.response;
      const detail = response?.data?.detail;
      if (!response) {
        toast.error("Could not reach the BrewStock server. Try again.");
      } else if (typeof detail === "string" && detail) {
        toast.error(detail);
      } else {
        toast.error(mode === "register" ? "Registration failed" : "Sign-in failed. Try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">
      <Panel className="auth-panel">
        <header className="auth-heading">
          <Coffee aria-hidden="true" />
          <h1>BrewStock</h1>
          <p>{mode === "register" ? (hasUsers ? "Create an account" : "Create your owner account") : "Sign in to the café workspace"}</p>
        </header>
        <Tabs label="Account access" value={mode} onChange={setMode} items={[{ id: "login", label: "Sign in" }, { id: "register", label: "Register" }]} />
        <form onSubmit={handleSubmit}>
          {mode === "register" && <Field label="Full name"><Input value={name} onChange={event => setName(event.target.value)} autoComplete="name" disabled={loading} /></Field>}
          <Field label={mode === "login" && !hasUsers ? "Email or username (optional for admin)" : "Email or username"}>
            <Input value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" disabled={loading} />
          </Field>
          {mode === "register" && !hasUsers && <Field label="Café name (optional)"><Input value={cafeName} onChange={event => setCafeName(event.target.value)} autoComplete="organization" disabled={loading} /></Field>}
          <div className="password-control">
            <Field label="Password">
              <Input type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === "register" ? "new-password" : "current-password"} disabled={loading} />
            </Field>
            <IconButton label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </IconButton>
          </div>
          {mode === "register" && <Field label="Confirm password"><Input type={showPassword ? "text" : "password"} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" disabled={loading} /></Field>}
          <Button type="submit" variant="primary" className="auth-submit" disabled={loading}>
            {loading ? (mode === "register" ? "Creating account…" : "Signing in…") : (mode === "register" ? "Create account" : "Sign in")}
          </Button>
        </form>
      </Panel>
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [lowCount, setLowCount] = useState(0);
  const [pendingOrders, setPendingOrders] = useState(0);
  const [token, setToken] = useState(localStorage.getItem("admin-token") || "");
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("admin-user") || "null");
    } catch {
      return null;
    }
  });
  const [settings, setSettings] = useState({ name: "BrewStock", currency_symbol: "₹", theme: "dark" });

  const [settingsStatus, setSettingsStatus] = useState("loading");

  const isCustomerMenu = window.location.pathname.startsWith("/menu/");

  const loadSettings = () => {
    getSettings().then(data => {
      setSettings(data);
      setSettingsStatus("ready");
    }).catch(() => setSettingsStatus("error"));
  };

  const handleLogout = () => {
    clearApiCache();
    localStorage.removeItem("admin-token");
    localStorage.removeItem("admin-user");
    setToken("");
    setUser(null);
    setPage("dashboard");
    setLowCount(0);
    setPendingOrders(0);
    setSettingsStatus("loading");
    setSettings({ name: "BrewStock", currency_symbol: "₹", theme: "dark" });
    toast.success("Logged out successfully");
  };

  const loadCounts = () => {
    getDashboard().then(d => setLowCount(d.low_stock_count)).catch(() => {});
    getOrders("pending")
      .then(d => setPendingOrders(Array.isArray(d) ? d.length : 0))
      .catch(() => {});
  };

  useEffect(() => {
    const onUnauthorized = () => {
      clearApiCache();
      localStorage.removeItem("admin-token");
      localStorage.removeItem("admin-user");
      setToken("");
      setUser(null);
    };
    window.addEventListener("auth:unauthorized", onUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", onUnauthorized);
  }, []);

  useEffect(() => {
    if (token && !isCustomerMenu) {
      verifyToken(token)
        .then((res) => {
          if (res?.user) {
            setUser(res.user);
            localStorage.setItem("admin-user", JSON.stringify(res.user));
          }
        })
        .catch(() => {
          clearApiCache();
          localStorage.removeItem("admin-token");
          localStorage.removeItem("admin-user");
          setToken("");
          setUser(null);
          toast.error("Session expired or invalid. Please log in again.");
        });
    }
  }, [token, isCustomerMenu]);

  useEffect(() => {
    const theme = settings?.theme || "dark";
    document.documentElement.setAttribute("data-theme", theme);
  }, [settings?.theme]);

  useEffect(() => {
    if (!token || isCustomerMenu) return;
    loadSettings();
    loadCounts();

    const onDataChanged = () => loadCounts();
    window.addEventListener("brewstock:data-changed", onDataChanged);
    const interval = setInterval(() => {
      if (!document.hidden) loadCounts();
    }, 20000);

    // Preload lazy route chunks in idle time so tab switching is instant
    const prefetchTimer = setTimeout(() => {
      import("./pages/Orders");
      import("./pages/POS");
      import("./pages/Inventory");
      import("./pages/MenuManagement");
      import("./pages/Tables");
      import("./pages/Revenue");
    }, 600);

    return () => {
      window.removeEventListener("brewstock:data-changed", onDataChanged);
      clearInterval(interval);
      clearTimeout(prefetchTimer);
    };
  }, [token, isCustomerMenu]);

  if (isCustomerMenu) {
    return (
      <Suspense fallback={<div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg-app)", color: "var(--text-secondary)" }}>Loading menu…</div>}>
        <CustomerMenu settings={settings} />
      </Suspense>
    );
  }

  if (!token) {
    return (
      <div style={{ minHeight: "100dvh", width: "100%", overflowY: "auto", background: "var(--bg-app)" }}>
        <Toaster position="top-right" toastOptions={{ className: "brew-toast" }} />
        <AuthScreen onLoginSuccess={(newToken, newUser) => { setToken(newToken); setUser(newUser); }} />
      </div>
    );
  }

  const PAGES = {
    dashboard: Dashboard,
    inventory: Inventory,
    stocklog:  StockLog,
    suppliers: Suppliers,
    reports:   Reports,
    menu:      MenuManagement,
    orders:    Orders,
    tables:    Tables,
    pos:       POS,
    customers: Customers,
    revenue:   Revenue,
    settings:  Settings,
  };

  const Page = PAGES[page] || Dashboard;
  return (
    <AppShell active={page} setActive={setPage} lowCount={lowCount} pendingOrders={pendingOrders}
      onLogout={handleLogout} settings={settings} user={user}>
      <Toaster position="top-right" toastOptions={{ className: "brew-toast" }} />
      <div key={page} className="page-container">
        <Suspense fallback={<Skeleton />}>
          {page === "settings" && settingsStatus !== "ready" ? (
            settingsStatus === "loading" ? <Skeleton label="Loading settings" /> :
              <EmptyState title="Could not load settings" error><Button onClick={() => { setSettingsStatus("loading"); loadSettings(); }}>Retry</Button></EmptyState>
          ) : <Page setPage={setPage} settings={settings} onSettingsChange={loadSettings} />}
        </Suspense>
      </div>
    </AppShell>
  );
}
