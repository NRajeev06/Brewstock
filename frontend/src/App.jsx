import { useState, useEffect } from "react";
import { Toaster, toast } from "react-hot-toast";
import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Inventory from "./pages/Inventory";
import StockLog from "./pages/StockLog";
import Suppliers from "./pages/Suppliers";
import Reports from "./pages/Reports";
import MenuManagement from "./pages/MenuManagement";
import Orders from "./pages/Orders";
import Tables from "./pages/Tables";
import POS from "./pages/POS";
import Revenue from "./pages/Revenue";
import Customers from "./pages/Customers";
import CustomerMenu from "./pages/CustomerMenu";
import { getDashboard, getOrders, loginAdmin, verifyToken, getSettings, updateSettings, changePassword, testSwipeConnection } from "./api";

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
    <div style={{ padding: 32, overflowY: "auto", height: "100%", background: "var(--bg-app)", display: "flex", flexDirection: "column", gap: 32 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 32, alignItems: "start" }}>
        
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

function Login({ onLoginSuccess }) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!password.trim()) {
      return toast.error("Please enter password");
    }
    setLoading(true);
    try {
      const res = await loginAdmin(password);
      localStorage.setItem("admin-token", res.token);
      onLoginSuccess(res.token);
      toast.success("Welcome back, Admin!");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Invalid Admin Password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      height: "100vh",
      width: "100vw",
      background: "radial-gradient(circle at top right, #1E1B18, var(--bg-app))",
      fontFamily: "'DM Sans', sans-serif"
    }}>
      <div style={{
        background: "rgba(26, 29, 35, 0.65)",
        backdropFilter: "blur(12px)",
        border: "1px solid rgba(42, 45, 53, 0.8)",
        borderRadius: 24,
        padding: "40px 48px",
        width: 420,
        boxShadow: "0 20px 40px rgba(0, 0, 0, 0.4), 0 0 50px rgba(249, 115, 22, 0.05)",
        textAlign: "center"
      }}>
        <div style={{
          width: 60,
          height: 60,
          background: "var(--accent-color)",
          borderRadius: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 32,
          margin: "0 auto 24px",
          boxShadow: "0 8px 24px rgba(249, 115, 22, 0.3)"
        }}>☕</div>
        <h2 style={{ fontSize: 24, fontWeight: 800, color: "#F9FAFB", marginBottom: 6, letterSpacing: "-0.5px" }}>BrewStock Admin</h2>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 32 }}>Enter your password to unlock the portal</p>
        
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ position: "relative", textAlign: "left" }}>
            <label style={{ display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "#5A5E68", marginBottom: 8, letterSpacing: "0.5px" }}>Admin Password</label>
            <input
              type={showPassword ? "text" : "password"}
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              disabled={loading}
              style={{
                width: "100%",
                padding: "12px 42px 12px 16px",
                borderRadius: 12,
                border: "1px solid var(--border-color)",
                background: "var(--bg-input)",
                color: "var(--text-primary)",
                fontSize: 14,
                outline: "none",
                transition: "all 0.2s"
              }}
              className="login-input"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              style={{
                position: "absolute",
                right: 14,
                bottom: 12,
                background: "none",
                border: "none",
                color: "#5A5E68",
                cursor: "pointer",
                fontSize: 16,
                padding: 0
              }}
            >
              {showPassword ? "👁️" : "🙈"}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              background: "var(--accent-color)",
              color: "#FFFFFF",
              border: "none",
              padding: "14px 20px",
              borderRadius: 12,
              fontWeight: 700,
              fontSize: 14,
              cursor: "pointer",
              transition: "all 0.2s",
              boxShadow: "0 4px 12px rgba(249, 115, 22, 0.2)",
              marginTop: 8
            }}
            className="login-submit-btn"
          >
            {loading ? "Verifying..." : "Unlock Portal"}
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
  const [settings, setSettings] = useState({ name: "BrewStock", currency_symbol: "₹", theme: "dark" });

  const isCustomerMenu = window.location.pathname.startsWith("/menu/");

  const loadSettings = () => {
    getSettings().then(setSettings).catch(() => {});
  };

  const handleLogout = () => {
    localStorage.removeItem("admin-token");
    setToken("");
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
      localStorage.removeItem("admin-token");
      setToken("");
    };
    window.addEventListener("auth:unauthorized", onUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", onUnauthorized);
  }, []);

  useEffect(() => {
    if (token && !isCustomerMenu) {
      verifyToken(token).catch(() => {
        localStorage.removeItem("admin-token");
        setToken("");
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
    loadCounts();
  }, [page, token, isCustomerMenu]);

  useEffect(() => {
    if (!token || isCustomerMenu) return;
    loadSettings();
    const interval = setInterval(loadCounts, 15000);
    return () => clearInterval(interval);
  }, [token, isCustomerMenu]);

  if (isCustomerMenu) {
    return <CustomerMenu settings={settings} />;
  }

  if (!token) {
    return (
      <div style={{ height: "100vh", width: "100vw", overflow: "hidden", background: "var(--bg-app)" }}>
        <Toaster position="top-right" toastOptions={{ style: { background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-color)", fontFamily: "'DM Sans', sans-serif", fontSize: 14 } }} />
        <Login onLoginSuccess={setToken} />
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
      <div style={{ display: "flex", height: "100vh", width: "100vw", overflow: "hidden", background: "var(--bg-app)" }}>
        <Toaster position="top-right" toastOptions={{ style: { background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-color)", fontFamily: "'DM Sans', sans-serif", fontSize: 14 } }} />
        <Sidebar active={page} setActive={setPage} lowCount={lowCount} pendingOrders={pendingOrders} onLogout={handleLogout} settings={settings} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", height: "100%" }}>
          <div style={{
            background: "var(--bg-card)", borderBottom: "1px solid var(--border-color)",
            padding: "16px 32px", display: "flex", alignItems: "center",
            justifyContent: "space-between", flexShrink: 0
          }}>
            <div>
              <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.4px", color: "var(--text-primary)" }}>{PAGE_TITLES[page]}</div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{today}</div>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              {pendingOrders > 0 && (
                <div onClick={() => setPage("orders")} style={{
                  background: "rgba(249,115,22,0.12)", border: "1px solid rgba(249,115,22,0.3)", color: "var(--accent-color)",
                  padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer"
                }}>🕐 {pendingOrders} pending order{pendingOrders > 1 ? "s" : ""}</div>
              )}
              {lowCount > 0 && (
                <div onClick={() => setPage("inventory")} style={{
                  background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", color: "#EF4444",
                  padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer"
                }}>⚠ {lowCount} item{lowCount > 1 ? "s" : ""} low on stock</div>
              )}
            </div>
          </div>
          <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div key={page} className="page-container">
              <Page setPage={setPage} settings={settings} onSettingsChange={loadSettings} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", width: "100vw", overflow: "hidden", background: "var(--bg-app)" }}>
      <Toaster position="top-right" toastOptions={{ style: { background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-color)", fontFamily: "'DM Sans', sans-serif", fontSize: 14 } }} />
      <Navbar active={page} setActive={setPage} lowCount={lowCount} pendingOrders={pendingOrders} onLogout={handleLogout} settings={settings} />
      <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
        <div className="cylinder-page-frame">
          <div key={page} className="page-container">
            <Page setPage={setPage} settings={settings} onSettingsChange={loadSettings} />
          </div>
        </div>
      </div>
    </div>
  );
}