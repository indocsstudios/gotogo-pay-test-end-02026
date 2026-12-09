// utils/sendBookingEmail.js
require("dotenv").config();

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

  const emailSubject = isAdmin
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
          email: process.env.BREVO_SENDER_EMAIL,
        },
        to: [{ email: toEmail }],
        subject: emailSubject,
        htmlContent: htmlContent,
      }),
    });

    const data = await response.json();

    if (response.ok) {
      console.log(
        `✅ [Brevo] Email sent successfully to ${toEmail} (Message ID: ${data.messageId})`
      );
    } else {
      console.error(`❌ [Brevo] Failed for ${toEmail}:`, data);
    }
  } catch (err) {
    console.error("❌ [Brevo] Network Error:", err.message);
  }
}

module.exports = sendBookingEmail;
