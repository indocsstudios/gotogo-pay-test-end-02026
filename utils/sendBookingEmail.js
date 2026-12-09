// utils/sendBookingEmail.js
require("dotenv").config();

// Common Brevo API Sender Helper
async function sendViaBrevo({ toEmail, subject, htmlContent }) {
  if (!toEmail) {
    console.warn("⚠️ [Brevo] Skipped: Recipient email missing.");
    return;
  }

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "api-key": process.env.BREVO_API_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: {
          name: "GoToGo Travel Solutions",
          email: process.env.BREVO_SENDER_EMAIL || "gotogo.care@gmail.com",
        },
        to: [{ email: toEmail }],
        subject,
        htmlContent,
      }),
    });

    const data = await response.json();

    if (response.ok) {
      console.log(`✅ [Brevo] Email sent successfully to ${toEmail} (Message ID: ${data.messageId})`);
    } else {
      console.error(`❌ [Brevo] Failed for ${toEmail}:`, data);
    }
  } catch (err) {
    console.error("❌ [Brevo] Network Error:", err.message);
  }
}

// ==================================================
// ✈️ 1. AIRPORT SHUTTLE EMAIL
// ==================================================
async function sendBookingEmail(bookingData, toEmail, isAdmin = false) {
  const {
    ticketNumber,
    names,
    phones,
    pickupDate,
    pickupLocation,
    boardingTime,
    terminal,
    serviceType,
    amountPaid,
    paymentId,
  } = bookingData;

  const ticketLink = `https://www.gotogotravelsolutions.com/your-ticket.html?ticket=${ticketNumber}`;

  const subject = isAdmin
    ? `🛎️ New Booking - Ticket #${ticketNumber}`
    : `🎫 Booking Confirmed - Ticket #${ticketNumber}`;

  const passengersHtml = names
    ? names
        .map(
          (name, i) =>
            `<li><strong>${name}</strong> (${phones && phones[i] ? phones[i] : "N/A"})</li>`
        )
        .join("")
    : "<li>No passenger details</li>";

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; padding: 20px; border-radius: 8px;">
      <h2 style="color: #0d6efd;">${
        isAdmin
          ? "New Airport Shuttle Booking Received"
          : "Your Airport Shuttle Booking is Confirmed!"
      }</h2>
      <p><strong>Ticket Number:</strong> #${ticketNumber}</p>
      <p><strong>Service Type:</strong> ${serviceType || "N/A"}</p>
      <p><strong>Pickup Date:</strong> ${pickupDate || "N/A"}</p>
      <p><strong>Boarding Time:</strong> ${boardingTime || "N/A"}</p>
      <p><strong>Pickup Location:</strong> ${pickupLocation || "N/A"}</p>
      <p><strong>Terminal:</strong> ${terminal || "N/A"}</p>
      <hr/>
      <h3>Passenger Details:</h3>
      <ul>${passengersHtml}</ul>
      <hr/>
      <p><strong>Amount Paid:</strong> $${amountPaid || "0"}</p>
      <p><strong>Payment ID:</strong> ${paymentId || "N/A"}</p>
      <br/>
      <a href="${ticketLink}" style="display: inline-block; padding: 12px 20px; background-color: #28a745; color: #ffffff; text-decoration: none; border-radius: 5px; font-weight: bold;">View / Download E-Ticket</a>
      <p style="margin-top: 20px; font-size: 12px; color: #666;">GoToGo Travel Solutions | care@gotogotravelsolutions.com</p>
    </div>
  `;

  await sendViaBrevo({ toEmail, subject, htmlContent });
}

// ==================================================
// 🚌 2. AGRA SHUTTLE EMAIL (Exact Branded Template)
// ==================================================
async function sendAgraBookingEmail(bookingData, toEmail, isAdmin = false) {
  const {
    ticketNumber = "PENDING",
    paymentMethod = "Unknown",
    paymentId = "N/A",
    cart = {},
    billing = {},
    travelers = [],
  } = bookingData;

  const isCash = paymentMethod === "Cash";
  const facilitiesHtml = (cart.optionTitle || "").replace(/^Option\s*\d+\s*:/i, " - ");
  const ticketLink = `https://www.gotogotravelsolutions.com/cart.html?ticket=${ticketNumber}`;

  let subject = "";
  let htmlContent = "";

  if (isAdmin) {
    const travelerInfoHtml = travelers
      .map(
        (t) => `
        <p>
          <strong>${t.type || "Traveler"}:</strong> ${t.name || "N/A"} (Age: ${t.age || "N/A"})<br>
          <strong>Passport:</strong> ${t.passport || "N/A"}<br>
          <strong>Document:</strong> <a href="${t.documentUrl || "#"}" target="_blank">View Copy</a>
        </p>`
      )
      .join("");

    subject = isCash
      ? `[CASH BOOKING] New Booking: ${cart.packageName || "N/A"} (${ticketNumber})`
      : `[ADMIN] New Booking Paid: ${cart.packageName || "N/A"} (${ticketNumber})`;

    htmlContent = `
      <h1>New Booking Received (${paymentMethod})</h1>
      <div style="background-color: #f4be30; padding: 10px; text-align: center;">
        <h2>Ticket Number: ${ticketNumber}</h2>
      </div>
      <h2>Booking Details</h2>
      <p><strong>Package:</strong> ${cart.packageName || "N/A"}</p>
      <p><strong>Tour Date:</strong> ${billing.tourDate || ""}</p>
      <p><strong>Total Price (USD):</strong> $${cart.totalPrice || ""}</p>
      <hr>
      <h2>Traveler Information</h2>
      ${travelerInfoHtml}
      <hr>
      <h2>Facilities</h2>
      <p><strong>${facilitiesHtml}</strong></p>
      <hr>
      <h2>Customer Information</h2>
      <p><strong>Name:</strong> ${billing.firstName || ""} ${billing.lastName || ""}</p>
      <p><strong>Email:</strong> ${billing.email || ""}</p>
      <p><strong>Mobile:</strong> ${billing.mobile || ""}</p>
      <p><strong>Hotel Name:</strong> ${billing.hotelName || ""}</p>
      <p><strong>Hotel Address:</strong> ${billing.hotelAddress || ""}</p>
      <p><strong>Additional Info:</strong> ${billing.additionalInfo || ""}</p>
      <hr>
      <h2>Payment Info</h2>
      <p><strong>Method:</strong> ${paymentMethod}</p>
      <p><strong>Payment ID:</strong> ${paymentId}</p>
    `;
  } else {
    const travelerInfoHtml = travelers
      .map((t) => `<p><strong>${t.type || "Traveler"}:</strong> ${t.name || "N/A"} (Age: ${t.age || "N/A"})</p>`)
      .join("");

    subject = isCash
      ? `✅ Booking Confirmed! Ticket: ${ticketNumber}`
      : `✅ Booking Confirmed! Ticket: ${ticketNumber} - GoToGo Travel Solutions`;

    const paymentText = isCash
      ? `<h2 style="color: red;">Payment Instructions</h2>
         <p>This booking is on <strong>Pay on Arrival</strong>. Please pay in cash at the start of the tour.</p>
         <p><strong>Total Price (USD):</strong> $${cart.totalPrice || ""}</p>`
      : `<h2 style="color: #0c52a2; font-size: 18px; margin-bottom: 10px;">Payment Details</h2>
         <p><strong>Total Paid (USD):</strong> $${cart.totalPrice || ""}</p>
         <p><strong>Payment ID:</strong> ${paymentId}</p>`;

    htmlContent = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: auto; padding: 20px; color: #333; line-height: 1.6;">
        <h1 style="color: #0c52a2; font-size: 24px;">Thank You For Your Booking, ${billing.firstName || ""}!</h1>
        <p style="font-size: 16px;">Your booking with GoToGo Travel Solutions is confirmed.</p>
        
        <div style="border: 2px dashed #f4be30; padding: 20px; background-color: #fff8e1; text-align: center; margin: 25px 0; border-radius: 8px;">
          <h2 style="margin:0; color: #333; text-transform: uppercase; letter-spacing: 1px; font-size: 16px;">Shuttle To Agra Ticket</h2>
          <h1 style="margin:10px 0; color: #f4be30; font-size: 28px; font-weight: bold;">${ticketNumber}</h1>
          <p style="margin:0; font-size: 13px; color: #666;">Please keep this ticket number handy for your trip.</p>
        </div>

        <hr>
        ${paymentText}
        <hr>
        <h2 style="color: #0c52a2; font-size: 18px; margin-bottom: 10px;">Booking Summary</h2>
        <p><strong>Package:</strong> ${cart.packageName || "N/A"}</p>
        <p><strong>Tour Date:</strong> ${billing.tourDate || ""}</p>
        <hr>
        <h2 style="color: #0c52a2; font-size: 18px; margin-bottom: 10px;">Facilities</h2>
        <p><strong>${facilitiesHtml}</strong></p>
        <hr>
        <h2 style="color: #0c52a2; font-size: 18px; margin-bottom: 10px;">Your Traveler Details</h2>
        ${travelerInfoHtml}
        <hr>

        <div style="margin: 30px 0;">
          <a href="mailto:care@gotogotravelsolutions.com" style="background:#f4be30; color:black; padding:12px 20px; margin-right:10px; border-radius:6px; text-decoration:none; font-weight:bold; display:inline-block;">Send Feedback</a>
          <a href="https://g.co/kgs/2Chx8BF" style="background:#f4be30; color:black; padding:12px 20px; border-radius:6px; text-decoration:none; font-weight:bold; display:inline-block;" target="_blank">Write a Review</a>
        </div>

        <div style="margin-top: 30px; font-size: 14px; color:#444; background-color: #f9f9f9; padding: 20px; border-radius: 8px; border: 1px solid #eee;">
          <p style="margin:0 0 8px 0;"><b>Note:</b> If you missed downloading your digital ticket, use the link below:</p>
          <a href="${ticketLink}" style="color:#0c52a2; font-weight:bold; text-decoration: underline;" target="_blank">
            Download My Ticket
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
        <p style="font-size: 13px; color: #888; text-align: center;">
          If you have any questions, contact us at <b>care@gotogotravelsolutions.com</b><br>
          Sincerely, <br><b>The GoToGo Travel Solutions Team</b>
        </p>
      </div>
    `;
  }

  await sendViaBrevo({ toEmail, subject, htmlContent });
}

module.exports = {
  sendBookingEmail,
  sendAgraBookingEmail,
};