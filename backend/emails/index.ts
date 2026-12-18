import * as React from 'react';
import { render } from '@react-email/render';
import { WelcomeEmail, WelcomeEmailProps } from './templates/WelcomeEmail';
import { PasswordResetEmail, PasswordResetEmailProps } from './templates/PasswordResetEmail';
import {
  BookingConfirmationEmail,
  BookingConfirmationEmailProps,
} from './templates/BookingConfirmationEmail';
import { PaymentFailedEmail, PaymentFailedEmailProps } from './templates/PaymentFailedEmail';
import {
  EmailVerificationEmail,
  EmailVerificationEmailProps,
} from './templates/EmailVerificationEmail';
import {
  RefundConfirmationEmail,
  RefundConfirmationEmailProps,
} from './templates/RefundConfirmationEmail';

export {
  WelcomeEmail,
  PasswordResetEmail,
  BookingConfirmationEmail,
  PaymentFailedEmail,
  EmailVerificationEmail,
  RefundConfirmationEmail,
};

export async function renderWelcomeEmail(
  props: WelcomeEmailProps
): Promise<{ html: string; text: string }> {
  const element = React.createElement(WelcomeEmail, props);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  return { html, text };
}

export async function renderPasswordResetEmail(
  props: PasswordResetEmailProps
): Promise<{ html: string; text: string }> {
  const element = React.createElement(PasswordResetEmail, props);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  return { html, text };
}

export async function renderBookingConfirmationEmail(
  props: BookingConfirmationEmailProps
): Promise<{ html: string; text: string }> {
  const element = React.createElement(BookingConfirmationEmail, props);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  return { html, text };
}

export async function renderPaymentFailedEmail(
  props: PaymentFailedEmailProps
): Promise<{ html: string; text: string }> {
  const element = React.createElement(PaymentFailedEmail, props);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  return { html, text };
}

export async function renderEmailVerificationEmail(
  props: EmailVerificationEmailProps
): Promise<{ html: string; text: string }> {
  const element = React.createElement(EmailVerificationEmail, props);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  return { html, text };
}

export async function renderRefundConfirmationEmail(
  props: RefundConfirmationEmailProps
): Promise<{ html: string; text: string }> {
  const element = React.createElement(RefundConfirmationEmail, props);
  const html = await render(element);
  const text = await render(element, { plainText: true });
  return { html, text };
}
