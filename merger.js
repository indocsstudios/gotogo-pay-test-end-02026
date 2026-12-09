require("dotenv").config();
const express = require("express");
const cors = require("cors");
const Razorpay = require("razorpay");
const crypto = require("crypto");
const mongoose = require("mongoose");
const {
  sendBookingEmail,
  sendAgraBookingEmail,
} = require("./utils/sendBookingEmail");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "gotogo.care@gmail.com";

// ==================================================
// 1. MIDDLEWARE
// ==================================================
app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ limit: "200mb", extended: true }));

const allowedOrigins = [
  "https://www.gotogo.in",
  "https://gotogo.in",
  "https://gotogo-merger.netlify.app",
  "http://127.0.0.1:5502",
  "http://127.0.0.1:5500",
  "http://localhost:5500",
  "https://www.gotogotravelsolutions.com",
  "https://gotogotravelsolutions.com",
];

app.use(
  cors({
    origin: function (origin, callback) {
      if (allowedOrigins.indexOf(origin) !== -1 || !origin) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);

// ==================================================
// 2. DATABASE & MODELS (SAME EXISTING COLLECTIONS)
// ==================================================
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB Connected (Clone Master DB)"))
  .catch((err) => console.error("❌ DB Connection Error:", err));

const agraSchema = new mongoose.Schema({
  ticketNumber: { type: String, required: true },
  paymentId: String,
  paymentMethod: String,
  amountPaid: Number,
  billing: Object,
  cart: Object,
  travelers: Array,
  createdAt: { type: Date, default: Date.now },
});
const AgraBooking = mongoose.model("AgraBooking", agraSchema, "bookings");

const airportSchema = new mongoose.Schema({
  ticketNumber: { type: String, required: true, unique: true },
  paymentId: String,
  paymentMethod: String,
  amountPaid: Number,
  billing: Object,
  travelers: Array,
  createdAt: { type: Date, default: Date.now },
});
const AirportBooking = mongoose.model(
  "AirportBooking",
  airportSchema,
  "airport-shuttle-bookings"
);

// ==================================================
// 3. HELPERS
// ==================================================
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

async function uploadToGitHub(base64Content, fileName) {
  try {
    const url = `https://api.github.com/repos/${process.env.GITHUB_USERNAME}/${process.env.GITHUB_REPO}/contents/passports/${fileName}`;
    const response = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "GoToGo-Backend",
      },
      body: JSON.stringify({
        message: `Upload passport ${fileName}`,
        content: base64Content,
        encoding: "base64",
      }),
    });
    if (!response.ok) return "Upload Failed";
    const data = await response.json();
    return data.content.html_url;
  } catch (error) {
    console.error("GitHub Upload Exception:", error);
    return "Upload Error";
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function processTravelerFiles(travelers) {
  const updatedTravelers = [];
  for (let i = 0; i < travelers.length; i++) {
    const t = travelers[i];
    if (t.passportFileBase64) {
      const timestamp = Date.now();
      const cleanName = (t.name || "traveler").replace(/[^a-zA-Z0-9]/g, "_");
      const fileName = `${timestamp}_${i}_${cleanName}.${t.fileExtension || "png"}`;
      console.log(`Uploading file ${i + 1}/${travelers.length}: ${fileName}`);

      const fileUrl = await uploadToGitHub(t.passportFileBase64, fileName);
      updatedTravelers.push({
        ...t,
        documentUrl: fileUrl,
        passportFileBase64: undefined,
        fileExtension: undefined,
      });
      await delay(1000);
    } else {
      updatedTravelers.push(t);
    }
  }
  return updatedTravelers;
}

async function addBookingToSheet(bookingDetails) {
  try {
    const payload = {
      ...bookingDetails,
      authToken: process.env.APPS_SCRIPT_AUTH_TOKEN,
    };
    const scriptURL =
      process.env.GOOGLE_SCRIPT_URL ||
      "https://script.google.com/macros/s/AKfycbzhRiT2g1RW5vlgpMv_IO-EH9JHUVchk1LcF0ofUD-WTzUS1TnwWzihrgDa8dqPIloW/exec";

    await fetch(scriptURL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    console.log("✅ Sent to Google Sheet");
  } catch (e) {
    console.error("❌ Sheet Error:", e.message);
  }
}

async function createSmartOrder(amount, receiptPrefix) {
  let usdAmount = amount;
  if (amount > 1000) {
    usdAmount = amount / 100;
  }

  const apiResponse = await fetch(
    `https://api.frankfurter.app/latest?amount=${usdAmount}&from=USD&to=INR`
  );
  if (!apiResponse.ok) throw new Error("Currency conversion failed");

  const data = await apiResponse.json();
  const inrValue = data.rates.INR;

  return await razorpay.orders.create({
    amount: Math.round(inrValue * 100),
    currency: "INR",
    receipt: `${receiptPrefix}_${Date.now()}`,
  });
}

// ==================================================
// 4. HEALTH CHECK
// ==================================================
app.get("/ping", (req, res) => {
  res.status(200).send("✅ Clone Master Server is Awake!");
});

// ==================================================
// 🚌 SECTION A: AGRA SHUTTLE ROUTES (/api/agra)
// ==================================================
app.post("/api/agra/create-order", async (req, res) => {
  try {
    const order = await createSmartOrder(req.body.amount, "receipt_agra");
    res.json(order);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/agra/verify", async (req, res) => {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    travelers,
    ticketNumber,
    billing,
    cart,
  } = req.body;

  const hmac = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET);
  hmac.update(razorpay_order_id + "|" + razorpay_payment_id);

  if (hmac.digest("hex") === razorpay_signature) {
    const travelersWithUrls = await processTravelerFiles(travelers || []);
    const completeData = {
      ...req.body,
      travelers: travelersWithUrls,
      paymentMethod: "Razorpay",
      paymentId: razorpay_payment_id,
    };

    try {
      await new AgraBooking({
        ticketNumber,
        paymentId: razorpay_payment_id,
        paymentMethod: "Razorpay",
        amountPaid: cart?.totalPrice || 0,
        billing,
        cart,
        travelers: travelersWithUrls,
      }).save();
      console.log("✅ Agra Ticket Saved in DB");
    } catch (e) {
      console.error("DB Error:", e.message);
    }

    await addBookingToSheet(completeData);

    // ✅ Send Brevo Emails (Customer + Admin)
    await Promise.all([
      sendAgraBookingEmail(completeData, billing?.email, false),
      sendAgraBookingEmail(completeData, ADMIN_EMAIL, true),
    ]);

    res.json({ success: true, travelers: travelersWithUrls });
  } else {
    res.status(400).json({ success: false, message: "Invalid Signature" });
  }
});

app.post("/api/agra/book-cash", async (req, res) => {
  try {
    const { travelers, ticketNumber, billing, cart } = req.body;
    const travelersWithUrls = await processTravelerFiles(travelers || []);
    const completeData = {
      ...req.body,
      travelers: travelersWithUrls,
      paymentMethod: "Cash",
      paymentId: "N/A",
    };

    try {
      await new AgraBooking({
        ticketNumber,
        paymentId: "N/A",
        paymentMethod: "Cash",
        amountPaid: cart?.totalPrice || 0,
        billing,
        cart,
        travelers: travelersWithUrls,
      }).save();
      console.log("✅ Agra Cash Ticket Saved in DB");
    } catch (e) {
      console.error("DB Error:", e.message);
    }

    await addBookingToSheet(completeData);

    // ✅ Send Brevo Emails (Customer + Admin)
    await Promise.all([
      sendAgraBookingEmail(completeData, billing?.email, false),
      sendAgraBookingEmail(completeData, ADMIN_EMAIL, true),
    ]);

    res.json({ success: true, message: "Cash booking processed." });
  } catch (error) {
    console.error("Agra Cash Error:", error.message);
    res.status(500).json({ success: false, message: "Server error." });
  }
});

app.get("/api/agra/ticket/:ticketId", async (req, res) => {
  try {
    const ticket = await AgraBooking.findOne({
      ticketNumber: req.params.ticketId,
    });
    if (ticket) res.json({ success: true, booking: ticket });
    else res.status(404).json({ success: false, message: "Ticket not found." });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// ✈️ SECTION B: AIRPORT SHUTTLE ROUTES (/api/airport)
// ==================================================
app.post("/api/airport/create-order", async (req, res) => {
  try {
    const order = await createSmartOrder(req.body.amount, "receipt_airport");
    res.json(order);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/airport/verify", async (req, res) => {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    bookingData,
    email,
  } = req.body;

  const hmac = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET);
  hmac.update(`${razorpay_order_id}|${razorpay_payment_id}`);

  if (hmac.digest("hex") === razorpay_signature) {
    try {
      bookingData.paymentId = razorpay_payment_id;
      const travelers = bookingData.names
        ? bookingData.names.map((name, index) => ({
            name: name,
            phone: bookingData.phones[index],
          }))
        : [];

      // 1. Save to MongoDB
      const newTicket = new AirportBooking({
        ticketNumber: bookingData.ticketNumber,
        paymentId: razorpay_payment_id,
        paymentMethod: "Razorpay",
        amountPaid: bookingData.amountPaid,
        billing: {
          pickupDate: bookingData.pickupDate,
          pickupLocation: bookingData.pickupLocation,
          boardingTime: bookingData.boardingTime,
          terminal: bookingData.terminal,
          serviceType: bookingData.serviceType,
        },
        travelers: travelers,
      });
      await newTicket.save();
      console.log("✅ Airport Ticket Saved in DB");

      // 2. Sync to Airport Google Sheet (with email & paymentStatus + response log)
      try {
        const airportSheetPayload = {
          ...bookingData,
          email: bookingData.email || email || "",
          paymentStatus: bookingData.paymentStatus || "Paid",
        };

        const sheetUrl =
          process.env.AIRPORT_SCRIPT_URL ||
          "https://script.google.com/macros/s/AKfycbzhRiT2g1RW5vlgpMv_IO-EH9JHUVchk1LcF0ofUD-WTzUS1TnwWzihrgDa8dqPIloW/exec";

        const sheetRes = await fetch(sheetUrl, {
          method: "POST",
          body: JSON.stringify(airportSheetPayload),
          headers: { "Content-Type": "application/json" },
        });

        const sheetText = await sheetRes.text();
        console.log("📄 Airport Sheet Response:", sheetRes.status, sheetText);
      } catch (sheetErr) {
        console.error("❌ Airport Sheet Error:", sheetErr.message);
      }

      // 3. Send Brevo Emails (Customer + Admin)
      await Promise.all([
        sendBookingEmail(bookingData, email, false),
        sendBookingEmail(bookingData, ADMIN_EMAIL, true),
      ]);

      res.json({ success: true });
    } catch (err) {
      console.error("❌ Airport Process Error:", err.message);
      res.status(500).json({ success: false, error: err.message });
    }
  } else {
    res.status(400).json({ success: false, error: "Invalid signature" });
  }
});

app.get("/api/airport/get-shuttle-ticket/:id", async (req, res) => {
  try {
    const ticket = await AirportBooking.findOne({
      ticketNumber: req.params.id,
    });
    if (!ticket)
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });
    res.json({ success: true, booking: ticket });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// START SERVER
// ==================================================
const server = app.listen(PORT, () => {
  console.log(`🚀 Clone Master Server running on http://localhost:${PORT}`);
});
server.setTimeout(300000);