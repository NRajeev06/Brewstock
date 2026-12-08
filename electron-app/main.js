const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
    titleBarStyle: "hiddenInset",
    backgroundColor: "#0F1115",
    icon: path.join(__dirname, "assets/icon.png"),
    title: "BrewStock — Café POS System",
    show: false,
  });

  // Load the React frontend
  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    mainWindow.loadFile(path.join(__dirname, "../frontend/dist/index.html"));
  }

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    mainWindow.maximize();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (mainWindow === null) createWindow();
});


// ── Thermal Printer IPC Handler ──────────────────────────────
ipcMain.handle("print-receipt", async (event, orderData) => {
  try {
    const escpos = require("escpos");
    escpos.USB = require("escpos-usb");

    const devices = escpos.USB.findPrinter();
    if (!devices || devices.length === 0) {
      return { success: false, error: "No USB printer found. Please connect your thermal printer." };
    }

    const device = new escpos.USB();
    const printer = new escpos.Printer(device);

    return new Promise((resolve) => {
      device.open((err) => {
        if (err) {
          resolve({ success: false, error: `Cannot open printer: ${err.message}` });
          return;
        }

        const now = new Date().toLocaleString("en-IN", {
          dateStyle: "short", timeStyle: "short"
        });

        printer
          .font("a")
          .align("ct")
          .style("bu")
          .size(1, 1)
          .text("BrewStock Cafe")
          .style("normal")
          .size(0, 0)
          .text("Thank you for visiting!")
          .text("--------------------------------")
          .align("lt")
          .text(`Order #${orderData.id}`)
          .text(`Date: ${now}`)
          .text(`Customer: ${orderData.customer_name || "Walk-in"}`)
          .text(`Table: ${orderData.table_number || "N/A"}`)
          .text("--------------------------------");

        orderData.order_items.forEach((item) => {
          const name = item.menu_item?.name || `Item #${item.menu_item_id}`;
          const qty = item.quantity;
          const price = item.subtotal.toFixed(0);
          const line = `${qty}x ${name}`.padEnd(24) + `Rs.${price}`;
          printer.text(line);
        });

        const gst = (orderData.total_amount * 0.05 / 1.05).toFixed(0);
        const subtotal = (orderData.total_amount - parseFloat(gst)).toFixed(0);

        printer
          .text("--------------------------------")
          .text(`Subtotal`.padEnd(24) + `Rs.${subtotal}`)
          .text(`GST (5%)`.padEnd(24) + `Rs.${gst}`)
          .style("bu")
          .text(`TOTAL`.padEnd(24) + `Rs.${orderData.total_amount.toFixed(0)}`)
          .style("normal")
          .text("--------------------------------")
          .align("ct");

        if (orderData.payment_method) {
          printer.text(`Paid via: ${orderData.payment_method.toUpperCase()}`);
        }

        printer
          .text(" ")
          .text("Powered by BrewStock")
          .text("--------------------------------")
          .cut()
          .close(() => {
            resolve({ success: true });
          });
      });
    });
  } catch (err) {
    return { success: false, error: err.message };
  }
});