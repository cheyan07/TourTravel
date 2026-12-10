import * as React from 'react';
import { Heading, Text } from '@react-email/components';
import { EmailLayout } from '../components/EmailLayout';
import { EmailSectionLabel } from '../components/EmailSectionLabel';
import { EmailButton } from '../components/EmailButton';
import { EmailDivider } from '../components/EmailDivider';

export interface PasswordResetEmailProps {
  firstName: string;
  resetURL: string;
  frontendUrl?: string;
}

export const PasswordResetEmail: React.FC<PasswordResetEmailProps> = ({
  firstName = 'Traveler',
  resetURL = 'http://localhost:5173/reset-password/sample-token-76002',
  frontendUrl = 'http://localhost:5173',
}) => {
  return (
    <EmailLayout
      previewText={`TourTravel Password Reset — Action required within 10 minutes`}
      frontendUrl={frontendUrl}
    >
      <EmailSectionLabel accent>SECURITY // ACCESS CREDENTIAL RESET</EmailSectionLabel>

      <Heading as="h1" style={headingStyle}>
        PASSWORD RESET REQUEST
      </Heading>

      <Text style={leadTextStyle}>Expedition account access authorization requested.</Text>

      <Text style={paragraphStyle}>
        Hi <strong>{firstName}</strong>,
      </Text>

      <Text style={paragraphStyle}>
        We received a verified request to reset the password for your TourTravel expedition account.
        For your security, this authorization link is active for <strong>10 minutes only</strong>{' '}
        from the time of this transmission.
      </Text>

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
                  <strong>CRITICAL SECURITY NOTICE:</strong> If you did not request this password
                  reset, your login credentials remain secure. You can safely disregard and delete
                  this email without any changes to your account.
                </Text>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <Text style={paragraphStyle}>
        Click the button below to establish a new password for your account:
      </Text>

      <EmailButton href={resetURL} variant="primary">
        RESET ACCOUNT PASSWORD ↗
      </EmailButton>

      <EmailDivider spacing="md" />

      {/* Raw fallback link for strict email clients */}
      <Text style={rawLinkNoticeStyle}>
        If the button above does not load, copy and paste this verification URL directly into your
        secure browser:
      </Text>
      <div style={rawUrlBoxStyle}>
        <code style={rawUrlStyle}>{resetURL}</code>
      </div>

      <Text style={signatureStyle}>— TourTravel Security & Identity Dispatch</Text>
    </EmailLayout>
  );
};

export default PasswordResetEmail;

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

const rawLinkNoticeStyle: React.CSSProperties = {
  margin: '0 0 8px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '11px',
  color: '#6B6B67',
  lineHeight: '16px',
};

const rawUrlBoxStyle: React.CSSProperties = {
  backgroundColor: '#FAFAF8',
  border: '1px solid #DEDED8',
  padding: '10px 12px',
  wordBreak: 'break-all',
  margin: '0 0 16px 0',
};

const rawUrlStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#121212',
};

const signatureStyle: React.CSSProperties = {
  margin: '12px 0 0 0',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#121212',
  fontWeight: 'bold',
  letterSpacing: '0.5px',
};
