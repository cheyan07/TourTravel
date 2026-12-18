import * as React from 'react';
import { Heading, Text } from '@react-email/components';
import { EmailLayout } from '../components/EmailLayout';
import { EmailSectionLabel } from '../components/EmailSectionLabel';
import { EmailButton } from '../components/EmailButton';
import { EmailDivider } from '../components/EmailDivider';

export interface RefundConfirmationEmailProps {
  firstName: string;
  tourName: string;
  bookingRef: string;
  refundRef: string;
  refundAmount: string;
  currency?: string;
  refundReason?: string;
  refundedAt?: string;
  bookingUrl?: string;
  frontendUrl?: string;
}

export const RefundConfirmationEmail: React.FC<RefundConfirmationEmailProps> = ({
  firstName = 'Traveler',
  tourName = 'The Himalayan Mountain Escape',
  bookingRef = 'TT-372620',
  refundRef = 're_test_mock_001',
  refundAmount = '19,999',
  currency = 'INR',
  refundReason = 'Booking cancellation processed',
  refundedAt = 'Dec 2026',
  bookingUrl = 'http://localhost:5173/my-tours',
  frontendUrl = 'http://localhost:5173',
}) => {
  return (
    <EmailLayout
      previewText={`Refund Confirmed: ₹${refundAmount} ${currency} for ${tourName} [#${bookingRef}] has been refunded via Stripe.`}
      frontendUrl={frontendUrl}
    >
      <EmailSectionLabel accent>STRIPE REFUND CONFIRMATION</EmailSectionLabel>

      <Heading as="h1" style={headingStyle}>
        REFUND COMPLETED
      </Heading>

      <Text style={leadTextStyle}>Full refund processed · Booking cancelled cleanly</Text>

      <Text style={paragraphStyle}>
        Hi <strong>{firstName}</strong>,
      </Text>

      <Text style={paragraphStyle}>
        Your cancellation and full refund for <strong>{tourName}</strong> has been confirmed by
        Stripe. The refunded funds have been issued back to your original payment method (most banks
        and card issuers settle refunds within 5–10 business days).
      </Text>

      {/* Refund Telemetry Matrix */}
      <div style={telemetryContainerStyle}>
        <div style={matrixHeaderStyle}>
          <span style={matrixTitleStyle}>REFUND RECEIPT TELEMETRY</span>
          <span style={confirmedBadgeStyle}>● REFUNDED / CANCELLED</span>
        </div>

        <table cellPadding="0" cellSpacing="0" border={0} style={{ width: '100%' }}>
          <tbody>
            <tr>
              <td style={dataCellLeftStyle}>
                <span style={cellLabelStyle}>EXPEDITION</span>
                <span style={cellValueStyle}>{tourName}</span>
              </td>
              <td style={dataCellRightStyle}>
                <span style={cellLabelStyle}>BOOKING REF</span>
                <span style={cellValueStyle}>#{bookingRef}</span>
              </td>
            </tr>
            <tr>
              <td style={dataCellLeftStyle}>
                <span style={cellLabelStyle}>STRIPE REFUND REF</span>
                <span style={monoValueStyle}>{refundRef}</span>
              </td>
              <td style={dataCellRightStyle}>
                <span style={cellLabelStyle}>SETTLEMENT DATE</span>
                <span style={cellValueStyle}>{refundedAt}</span>
              </td>
            </tr>
            <tr>
              <td style={dataCellLeftBottomStyle}>
                <span style={cellLabelStyle}>REFUND AMOUNT</span>
                <span style={amountValueStyle}>
                  ₹{refundAmount} {currency}
                </span>
              </td>
              <td style={dataCellRightBottomStyle}>
                <span style={cellLabelStyle}>REASON / NOTE</span>
                <span style={cellValueStyle}>{refundReason}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <Text style={paragraphStyle}>
        You can view the updated status and cancellation receipt anytime from your reserved trips
        dashboard:
      </Text>

      <EmailButton href={bookingUrl} variant="primary">
        VIEW BOOKING HISTORY ↗
      </EmailButton>

      <EmailDivider spacing="md" />

      <Text style={footnoteStyle}>
        Keep your booking reference (<strong>#{bookingRef}</strong>) and Stripe refund reference (
        <strong>{refundRef}</strong>) for your bank or expense records.
      </Text>

      <Text style={signatureStyle}>— The TourTravel Backcountry Dispatch Team</Text>
    </EmailLayout>
  );
};

export default RefundConfirmationEmail;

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
  margin: '0 0 16px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '14px',
  lineHeight: '22px',
  color: '#333333',
};

const telemetryContainerStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #DEDED8',
  margin: '24px 0',
};

const matrixHeaderStyle: React.CSSProperties = {
  backgroundColor: '#121212',
  padding: '8px 14px',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};

const matrixTitleStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '10px',
  color: '#B3B8B2',
  letterSpacing: '1.5px',
  textTransform: 'uppercase',
  fontWeight: 'bold',
};

const confirmedBadgeStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '10px',
  color: '#63F76B',
  fontWeight: 'bold',
  letterSpacing: '1px',
  textTransform: 'uppercase',
};

const dataCellLeftStyle: React.CSSProperties = {
  padding: '12px 14px',
  borderBottom: '1px solid #ECECE6',
  borderRight: '1px solid #ECECE6',
  width: '50%',
  verticalAlign: 'top',
};

const dataCellRightStyle: React.CSSProperties = {
  padding: '12px 14px',
  borderBottom: '1px solid #ECECE6',
  width: '50%',
  verticalAlign: 'top',
};

const dataCellLeftBottomStyle: React.CSSProperties = {
  padding: '12px 14px',
  borderRight: '1px solid #ECECE6',
  width: '50%',
  verticalAlign: 'top',
};

const dataCellRightBottomStyle: React.CSSProperties = {
  padding: '12px 14px',
  width: '50%',
  verticalAlign: 'top',
};

const cellLabelStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  color: '#8E8E8A',
  letterSpacing: '1px',
  textTransform: 'uppercase',
  marginBottom: '4px',
};

const cellValueStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '13px',
  color: '#121212',
  fontWeight: 700,
};

const monoValueStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#121212',
  fontWeight: 700,
  wordBreak: 'break-all',
};

const amountValueStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '16px',
  color: '#121212',
  fontWeight: 800,
};

const footnoteStyle: React.CSSProperties = {
  margin: '0 0 10px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '12px',
  lineHeight: '18px',
  color: '#6B6B67',
};

const signatureStyle: React.CSSProperties = {
  margin: '12px 0 0 0',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#8E8E8A',
  letterSpacing: '1px',
  textTransform: 'uppercase',
};
