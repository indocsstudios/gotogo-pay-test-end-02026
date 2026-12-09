require("dotenv").config();
const crypto = require("crypto");

// 👇 Yahan apna naya Render URL daalein (bina last '/' ke)
const RENDER_URL = "https://gotogo-pay-test-end-02026.onrender.com";

async function testAirportBooking() {
  const orderId = "order_test_" + Date.now();
  const paymentId = "pay_test_" + Date.now();
  const ticketNo = "AIR-TEST-" + Math.floor(1000 + Math.random() * 9000);

  // Aapke .env ke secret se valid signature generate hoga
  const signature = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const payload = {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
    email: "devanshrajput032006@gmail.com", // 👈 Apna test email
    bookingData: {
      ticketNumber: ticketNo,
      names: ["Devansh Test"],
      phones: ["9876543210"],
      pickupDate: "2026-12-20",
      pickupLocation: "Delhi Airport T3",
      boardingTime: "10:30 AM",
      terminal: "Terminal 3",
      serviceType: "Airport Shuttle",
      amountPaid: 45,
    },
  };

  console.log(`🚀 Testing Airport Booking (${ticketNo})...`);

  const res = await fetch(`${RENDER_URL}/api/airport/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  console.log("Server Response:", data);

  if (data.success) {
    console.log(
      `✅ Ticket check URL: ${RENDER_URL}/api/airport/get-shuttle-ticket/${ticketNo}`
    );
  }
}

testAirportBooking();