import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | undefined;

function gmailTransporter() {
  const user = process.env.GMAIL_USER;
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;

  if (!user || !clientId || !clientSecret || !refreshToken) {
    throw new Error("Gmail OAuth2 email settings are incomplete");
  }

  transporter ??= nodemailer.createTransport({
    service: "gmail",
    auth: {
      type: "OAuth2",
      user,
      clientId,
      clientSecret,
      refreshToken,
    },
  });

  return { transporter, user };
}

export async function sendVerificationCode(email: string, code: string) {
  const { transporter: mailer, user } = gmailTransporter();

  await mailer.sendMail({
    from: user,
    to: email,
    subject: "Your verification code",
    text: `Your verification code is ${code}. It expires in 10 minutes.`,
    html: `<p>Your verification code is <strong>${code}</strong>.</p><p>It expires in 10 minutes.</p>`,
  });
}
