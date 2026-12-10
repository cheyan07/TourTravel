import * as React from 'react';
import { Heading, Text } from '@react-email/components';
import { EmailLayout } from '../components/EmailLayout';
import { EmailSectionLabel } from '../components/EmailSectionLabel';
import { EmailDivider } from '../components/EmailDivider';

export interface EmailVerificationEmailProps {
  firstName?: string;
  otp: string;
  frontendUrl?: string;
}

export const EmailVerificationEmail: React.FC<EmailVerificationEmailProps> = ({
  firstName = 'Traveler',
  otp = '000000',
  frontendUrl = 'http://localhost:5173',
}) => {
  return (
    <EmailLayout
      previewText={`Your TourTravel verification code is ${otp}. Valid for 10 minutes.`}
      frontendUrl={frontendUrl}
    >
      <EmailSectionLabel accent>SECURITY // EMAIL OWNERSHIP VERIFICATION</EmailSectionLabel>

      <Heading as="h1" style={headingStyle}>
        VERIFICATION CODE
      </Heading>

      <Text style={leadTextStyle}>Expedition traveler identity confirmation</Text>

      <Text style={paragraphStyle}>
        Hi <strong>{firstName}</strong>,
      </Text>

      <Text style={paragraphStyle}>
        Thank you for choosing TourTravel. To confirm ownership of this email address and activate
        your expedition account, enter the 6-digit security code below in your browser:
      </Text>

      {/* Prominent OTP Display Box */}
      <div style={otpWrapperStyle}>
        <div style={otpCardStyle}>
          <div style={otpTagStyle}>6-DIGIT VERIFICATION CODE</div>
          <Text style={otpTextStyle}>{otp}</Text>
          <div style={otpExpiryStyle}>
            ⏱ EXPIRES IN <strong>10 MINUTES</strong> &bull; SINGLE USE ONLY
          </div>
        </div>
      </div>

      {/* Security alert callout */}
      <div style={securityBoxStyle}>
        <table cellPadding="0" cellSpacing="0" border={0} style={{ width: '100%' }}>
          <tbody>
            <tr>
              <td style={{ verticalAlign: 'top', width: '24px' }}>
                <span style={{ fontSize: '14px', lineHeight: '1' }}>🛡️</span>
              </td>
              <td style={{ verticalAlign: 'top', paddingLeft: '8px' }}>
                <Text style={securityNoticeStyle}>
                  <strong>CRITICAL SECURITY NOTICE:</strong> Never share this verification code with
                  anyone. TourTravel guides, staff, or support will NEVER ask for this code. If you
                  did not request this verification, no account has been created and you can safely
                  ignore this email.
                </Text>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <EmailDivider spacing="md" />

      <Text style={signatureStyle}>
        TOURTRAVEL EXPEDITION SECURITY COLLECTIVE &bull; AUTOMATED DISPATCH
      </Text>
    </EmailLayout>
  );
};

// -----------------------------------------------------------------------------
// Component Styles (Black & White with Neon Green #63F76B Accents)
// -----------------------------------------------------------------------------

const headingStyle: React.CSSProperties = {
  margin: '12px 0 6px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '24px',
  fontWeight: '800',
  letterSpacing: '-0.5px',
  color: '#121212',
  textTransform: 'uppercase',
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

const otpWrapperStyle: React.CSSProperties = {
  textAlign: 'center',
  margin: '24px 0',
};

const otpCardStyle: React.CSSProperties = {
  display: 'inline-block',
  backgroundColor: '#121212',
  border: '1px solid #2A2E2B',
  borderLeft: '4px solid #63F76B',
  padding: '20px 32px',
  textAlign: 'center',
  minWidth: '280px',
};

const otpTagStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '10px',
  color: '#8C938D',
  letterSpacing: '2px',
  textTransform: 'uppercase',
  marginBottom: '8px',
};

const otpTextStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '36px',
  fontWeight: '800',
  letterSpacing: '10px',
  color: '#63F76B',
  margin: '0',
  lineHeight: '1.2',
  textShadow: '0 0 12px rgba(99, 247, 107, 0.25)',
};

const otpExpiryStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#A3A8A2',
  letterSpacing: '1px',
  textTransform: 'uppercase',
  marginTop: '10px',
};

const securityBoxStyle: React.CSSProperties = {
  backgroundColor: '#FFFBEB',
  border: '1px solid #FDE68A',
  padding: '14px 16px',
  margin: '18px 0',
};

const securityNoticeStyle: React.CSSProperties = {
  margin: '0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '12px',
  lineHeight: '18px',
  color: '#92400E',
};

const signatureStyle: React.CSSProperties = {
  margin: '12px 0 0 0',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#8E8E8A',
  letterSpacing: '1px',
  textTransform: 'uppercase',
};

export default EmailVerificationEmail;
