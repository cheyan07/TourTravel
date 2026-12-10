import * as React from 'react';
import { Heading, Text } from '@react-email/components';
import { EmailLayout } from '../components/EmailLayout';
import { EmailSectionLabel } from '../components/EmailSectionLabel';
import { EmailButton } from '../components/EmailButton';
import { EmailDivider } from '../components/EmailDivider';

export interface PaymentFailedEmailProps {
  firstName: string;
  tourName: string;
  bookingRef: string;
  retryUrl?: string;
  frontendUrl?: string;
}

export const PaymentFailedEmail: React.FC<PaymentFailedEmailProps> = ({
  firstName = 'Traveler',
  tourName = 'The Sahyadri Adventure Trail',
  bookingRef = 'TT-892104',
  retryUrl = 'http://localhost:5173/tours',
  frontendUrl = 'http://localhost:5173',
}) => {
  return (
    <EmailLayout
      previewText={`Payment Notification: Expedition checkout for ${tourName} [#${bookingRef}] was not completed.`}
      frontendUrl={frontendUrl}
    >
      <EmailSectionLabel>BILLING ALERT // PAYMENT UNCONFIRMED</EmailSectionLabel>

      <Heading as="h1" style={headingStyle}>
        PAYMENT NOT COMPLETED
      </Heading>

      <Text style={leadTextStyle}>Stripe checkout interrupted or unconfirmed</Text>

      <Text style={paragraphStyle}>
        Hi <strong>{firstName}</strong>,
      </Text>

      <Text style={paragraphStyle}>
        We noticed that your checkout attempt for <strong>{tourName}</strong> (Ref #{bookingRef})
        was not completed or could not be verified by Stripe.
      </Text>

      {/* Reassurance Callout */}
      <div style={alertBoxStyle}>
        <table cellPadding="0" cellSpacing="0" border={0} style={{ width: '100%' }}>
          <tbody>
            <tr>
              <td style={{ verticalAlign: 'top', width: '24px' }}>
                <span style={{ fontSize: '14px', lineHeight: '1' }}>⚠️</span>
              </td>
              <td style={{ verticalAlign: 'top', paddingLeft: '8px' }}>
                <Text style={alertNoticeStyle}>
                  <strong>NO CHARGE APPLIED:</strong> No funds were finalized from your card or
                  account. Your departure has not been reserved, and you can re-attempt your
                  reservation anytime.
                </Text>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <Text style={paragraphStyle}>
        Common reasons include card authorization timeouts, 3D Secure verification cancellation, or
        session expiration. You can start a fresh checkout attempt below:
      </Text>

      <EmailButton href={retryUrl} variant="primary">
        RETRY EXPEDITION CHECKOUT ↗
      </EmailButton>

      <EmailDivider spacing="md" />

      <Text style={footnoteStyle}>
        If you believe your payment was deducted by your bank, please keep this reference (
        <strong>#{bookingRef}</strong>) and reply directly to this dispatch desk with your
        transaction details.
      </Text>

      <Text style={signatureStyle}>— The TourTravel Backcountry Dispatch Team</Text>
    </EmailLayout>
  );
};

export default PaymentFailedEmail;

const headingStyle: React.CSSProperties = {
  margin: '8px 0 6px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '24px',
  fontWeight: 900,
  letterSpacing: '-0.5px',
  color: '#121212',
  textTransform: 'uppercase',
  lineHeight: '1.2',
};

const leadTextStyle: React.CSSProperties = {
  margin: '0 0 20px 0',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '12px',
  color: '#6B6B67',
  letterSpacing: '1px',
  textTransform: 'uppercase',
};

const paragraphStyle: React.CSSProperties = {
  margin: '0 0 14px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '14px',
  lineHeight: '22px',
  color: '#333333',
};

const alertBoxStyle: React.CSSProperties = {
  backgroundColor: '#FEF2F2',
  border: '1px solid #FECACA',
  padding: '14px 16px',
  margin: '18px 0',
};

const alertNoticeStyle: React.CSSProperties = {
  margin: '0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '12px',
  lineHeight: '18px',
  color: '#991B1B',
};

const footnoteStyle: React.CSSProperties = {
  margin: '0 0 8px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '12px',
  lineHeight: '18px',
  color: '#777777',
};

const signatureStyle: React.CSSProperties = {
  margin: '12px 0 0 0',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#121212',
  fontWeight: 'bold',
  letterSpacing: '0.5px',
};
