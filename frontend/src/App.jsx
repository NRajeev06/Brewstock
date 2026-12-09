import { useState, useEffect, lazy, Suspense } from "react";
import { Toaster, toast } from "react-hot-toast";
import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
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

const PAGE_TITLES = {
  dashboard: "Dashboard",
  inventory: "Inventory",
  stocklog:  "Stock Log",
  suppliers: "Suppliers",
  reports:   "Reports",
  menu:      "Menu Management",
  orders:    "Orders",
  tables:    "Tables",
  pos:       "POS Counter",
  customers: "CRM & Loyalty",
  revenue:   "Revenue",
  settings:  "Settings",
};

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
            borderRadius: 16,
            padding: 28,
            boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)"
          }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: "#F9FAFB", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
              <span>☕</span> Café Profile
            </h3>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 24 }}>Update your café identity and currency system.</p>
            
            <form onSubmit={handleUpdateDetails} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Café Name</label>
                <input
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
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Currency Symbol</label>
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
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Application Theme</label>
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
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Navigation Bar Layout Style</label>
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
                  color: "#FFFFFF",
                  border: "none",
                  padding: "12px 20px",
                  borderRadius: 10,
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: "pointer",
                  transition: "all 0.2s",
                  alignSelf: "flex-start",
                  boxShadow: "0 4px 12px rgba(249, 115, 22, 0.15)"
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
            borderRadius: 16,
            padding: 28,
            boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)"
          }}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: "#F9FAFB", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
              <span>📡</span> External Payment Integrations
            </h3>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 24 }}>Setup external swipe terminals and customer scan UPI VPA.</p>
            
            <form onSubmit={handleUpdateDetails} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>UPI Integration Type</label>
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
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>UPI ID / VPA (For Dynamic QR Codes)</label>
                  <input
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
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Razorpay Key ID</label>
                    <input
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
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Razorpay Key Secret</label>
                    <input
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
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Terminal Integration Mode</label>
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
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Swipe Terminal IP</label>
                    <input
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
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Port</label>
                    <input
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
                    color: "#FFFFFF",
                    border: "none",
                    padding: "12px 20px",
                    borderRadius: 10,
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: "pointer",
                    transition: "all 0.2s",
                    boxShadow: "0 4px 12px rgba(249, 115, 22, 0.15)"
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
          borderRadius: 16,
          padding: 28,
          boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)"
        }}>
          <h3 style={{ fontSize: 18, fontWeight: 700, color: "#F9FAFB", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
            <span>🔑</span> Security Settings
          </h3>
          <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 24 }}>Update your portal login password.</p>
          
          <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Old Password</label>
              <input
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
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>New Password</label>
              <input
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
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 8 }}>Confirm New Password</label>
              <input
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
                color: "#FFFFFF",
                border: "none",
                padding: "12px 20px",
                borderRadius: 10,
                fontWeight: 700,
                fontSize: 14,
                cursor: "pointer",
                transition: "all 0.2s",
                alignSelf: "flex-start",
                boxShadow: "0 4px 12px rgba(249, 115, 22, 0.15)"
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
      toast.error(err.response?.data?.detail || (mode === "register" ? "Registration failed" : "Invalid credentials"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: "100dvh",
      width: "100vw",
      padding: "16px",
      overflowY: "auto",
      background: "radial-gradient(circle at top right, #1E1B18, var(--bg-app))",
      fontFamily: "'DM Sans', sans-serif"
    }}>
      <div className="auth-card" style={{
        background: "rgba(26, 29, 35, 0.65)",
        backdropFilter: "blur(12px)",
        border: "1px solid rgba(42, 45, 53, 0.8)",
        borderRadius: 24,
        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.4), 0 0 50px rgba(249, 115, 22, 0.05)",
        textAlign: "center"
      }}>
        <div style={{
          width: 56,
          height: 56,
          background: "var(--accent-color)",
          borderRadius: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 28,
          margin: "0 auto 18px",
          boxShadow: "0 8px 24px rgba(249, 115, 22, 0.3)"
        }}>☕</div>
        <h2 style={{ fontSize: 24, fontWeight: 800, color: "#F9FAFB", marginBottom: 6, letterSpacing: "-0.5px" }}>
          BrewStock Portal
        </h2>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 22 }}>
          {mode === "register"
            ? (hasUsers ? "Create a new account to access the portal" : "Create your owner account to get started")
            : "Sign in with your email/username and password"}
        </p>

        {/* Login / Register Switcher */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 6,
          background: "var(--bg-input)",
          padding: 4,
          borderRadius: 12,
          border: "1px solid var(--border-color)",
          marginBottom: 20
        }}>
          {[
            { id: "login", label: "Sign In" },
            { id: "register", label: "Register" },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              style={{
                padding: "9px 12px",
                borderRadius: 9,
                border: "none",
                fontWeight: 700,
                fontSize: 13,
                background: mode === tab.id ? "var(--accent-color)" : "transparent",
                color: mode === tab.id ? "#FFFFFF" : "var(--text-secondary)",
                cursor: "pointer"
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {mode === "register" && (
            <div style={{ textAlign: "left" }}>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 6, letterSpacing: "0.5px" }}>
                Full Name
              </label>
              <input
                type="text"
                placeholder="e.g. Alex Johnson"
                value={name}
                onChange={e => setName(e.target.value)}
                disabled={loading}
                className="login-input"
                style={{
                  width: "100%", padding: "11px 14px", borderRadius: 12,
                  border: "1px solid var(--border-color)", background: "var(--bg-input)",
                  color: "var(--text-primary)", fontSize: 14, outline: "none"
                }}
              />
            </div>
          )}

          <div style={{ textAlign: "left" }}>
            <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 6, letterSpacing: "0.5px" }}>
              {mode === "login" && !hasUsers ? "Email or Username (optional for admin)" : "Email or Username"}
            </label>
            <input
              type="text"
              placeholder="e.g. owner@cafe.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              disabled={loading}
              autoComplete="username"
              className="login-input"
              style={{
                width: "100%", padding: "11px 14px", borderRadius: 12,
                border: "1px solid var(--border-color)", background: "var(--bg-input)",
                color: "var(--text-primary)", fontSize: 14, outline: "none"
              }}
            />
          </div>

          {mode === "register" && !hasUsers && (
            <div style={{ textAlign: "left" }}>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 6, letterSpacing: "0.5px" }}>
                Café Name (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. BrewStock Cafe"
                value={cafeName}
                onChange={e => setCafeName(e.target.value)}
                disabled={loading}
                className="login-input"
                style={{
                  width: "100%", padding: "11px 14px", borderRadius: 12,
                  border: "1px solid var(--border-color)", background: "var(--bg-input)",
                  color: "var(--text-primary)", fontSize: 14, outline: "none"
                }}
              />
            </div>
          )}

          <div style={{ position: "relative", textAlign: "left" }}>
            <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 6, letterSpacing: "0.5px" }}>
              Password
            </label>
            <input
              type={showPassword ? "text" : "password"}
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              disabled={loading}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              className="login-input"
              style={{
                width: "100%", padding: "11px 42px 11px 14px", borderRadius: 12,
                border: "1px solid var(--border-color)", background: "var(--bg-input)",
                color: "var(--text-primary)", fontSize: 14, outline: "none"
              }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              style={{
                position: "absolute", right: 14, bottom: 11,
                background: "none", border: "none", color: "#5A5E68",
                cursor: "pointer", fontSize: 16, padding: 0
              }}
            >
              {showPassword ? "👁️" : "🙈"}
            </button>
          </div>

          {mode === "register" && (
            <div style={{ textAlign: "left" }}>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: 6, letterSpacing: "0.5px" }}>
                Confirm Password
              </label>
              <input
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                disabled={loading}
                autoComplete="new-password"
                className="login-input"
                style={{
                  width: "100%", padding: "11px 14px", borderRadius: 12,
                  border: "1px solid var(--border-color)", background: "var(--bg-input)",
                  color: "var(--text-primary)", fontSize: 14, outline: "none"
                }}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="login-submit-btn"
            style={{
              background: "var(--accent-color)",
              color: "#FFFFFF",
              border: "none",
              padding: "13px 20px",
              borderRadius: 12,
              fontWeight: 700,
              fontSize: 14,
              cursor: "pointer",
              transition: "all 0.2s",
              boxShadow: "0 4px 12px rgba(249, 115, 22, 0.2)",
              marginTop: 6
            }}
          >
            {loading
              ? (mode === "register" ? "Creating Account..." : "Signing In...")
              : (mode === "register" ? "Create Account" : "Sign In")}
          </button>
        </form>
      </div>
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
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState({ name: "BrewStock", currency_symbol: "₹", theme: "dark" });

  const isCustomerMenu = window.location.pathname.startsWith("/menu/");

  const loadSettings = () => {
    getSettings().then(setSettings).catch(() => {});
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
    const interval = setInterval(loadCounts, 20000);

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
      <div style={{ minHeight: "100dvh", width: "100vw", overflowY: "auto", background: "var(--bg-app)" }}>
        <Toaster position="top-right" toastOptions={{ style: { background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-color)", fontFamily: "'DM Sans', sans-serif", fontSize: 14 } }} />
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
  const currentNavLayout = settings?.nav_layout || "top";
  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "long", year: "numeric", month: "long", day: "numeric"
  });

  if (currentNavLayout === "sidebar") {
    return (
      <div style={{ display: "flex", height: "100dvh", width: "100vw", overflow: "hidden", background: "var(--bg-app)" }}>
        <Toaster position="top-right" toastOptions={{ style: { background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-color)", fontFamily: "'DM Sans', sans-serif", fontSize: 14 } }} />
        <div className="sidebar-desktop">
          <Sidebar active={page} setActive={setPage} lowCount={lowCount} pendingOrders={pendingOrders} onLogout={handleLogout} settings={settings} user={user} />
        </div>
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 240, display: "flex" }}
          >
            <div onClick={e => e.stopPropagation()} style={{ height: "100%" }}>
              <Sidebar
                active={page}
                setActive={(id) => { setPage(id); setSidebarOpen(false); }}
                lowCount={lowCount}
                pendingOrders={pendingOrders}
                onLogout={handleLogout}
                settings={settings}
                user={user}
                onClose={() => setSidebarOpen(false)}
              />
            </div>
          </div>
        )}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", height: "100%", minWidth: 0 }}>
          <div style={{
            background: "var(--bg-card)", borderBottom: "1px solid var(--border-color)",
            padding: "12px 18px", display: "flex", alignItems: "center",
            justifyContent: "space-between", flexShrink: 0, gap: 10
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <button
                className="mobile-sidebar-bar"
                onClick={() => setSidebarOpen(true)}
                style={{
                  background: "var(--bg-input)", border: "1px solid var(--border-color)",
                  color: "var(--text-primary)", borderRadius: 8, padding: "6px 10px",
                  fontSize: 16, fontWeight: 700, alignItems: "center", justifyContent: "center"
                }}
              >☰</button>
              <div>
                <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.4px", color: "var(--text-primary)" }}>{PAGE_TITLES[page]}</div>
                <div className="navbar-hide-mobile" style={{ fontSize: 12, color: "var(--text-secondary)" }}>{today}</div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {pendingOrders > 0 && (
                <div onClick={() => setPage("orders")} style={{
                  background: "rgba(249,115,22,0.12)", border: "1px solid rgba(249,115,22,0.3)", color: "var(--accent-color)",
                  padding: "6px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer"
                }}>🕐 {pendingOrders} pending</div>
              )}
              {lowCount > 0 && (
                <div onClick={() => setPage("inventory")} style={{
                  background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", color: "#EF4444",
                  padding: "6px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer"
                }}>⚠ {lowCount} low</div>
              )}
            </div>
          </div>
          <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div key={page} className="page-container">
              <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--text-secondary)", fontSize: 14 }}>Loading…</div>}>
                <Page setPage={setPage} settings={settings} onSettingsChange={loadSettings} />
              </Suspense>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh", width: "100vw", overflow: "hidden", background: "var(--bg-app)" }}>
      <Toaster position="top-right" toastOptions={{ style: { background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-color)", fontFamily: "'DM Sans', sans-serif", fontSize: 14 } }} />
      <Navbar active={page} setActive={setPage} lowCount={lowCount} pendingOrders={pendingOrders} onLogout={handleLogout} settings={settings} user={user} />
      <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
        <div className="cylinder-page-frame">
          <div key={page} className="page-container">
            <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--text-secondary)", fontSize: 14 }}>Loading…</div>}>
              <Page setPage={setPage} settings={settings} onSettingsChange={loadSettings} />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}