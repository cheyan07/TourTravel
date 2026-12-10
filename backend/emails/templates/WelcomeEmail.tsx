import * as React from 'react';
import { Heading, Text } from '@react-email/components';
import { EmailLayout } from '../components/EmailLayout';
import { EmailSectionLabel } from '../components/EmailSectionLabel';
import { EmailButton } from '../components/EmailButton';
import { EmailDivider } from '../components/EmailDivider';

export interface WelcomeEmailProps {
  firstName: string;
  url: string;
  frontendUrl?: string;
}

export const WelcomeEmail: React.FC<WelcomeEmailProps> = ({
  firstName = 'Traveler',
  url = 'http://localhost:5173/me',
  frontendUrl = 'http://localhost:5173',
}) => {
  return (
    <EmailLayout
      previewText={`Welcome to TourTravel, ${firstName}. Your expedition portal is ready.`}
      frontendUrl={frontendUrl}
    >
      <EmailSectionLabel>01. TRAVELER MANIFEST INITIALIZED</EmailSectionLabel>

      <Heading as="h1" style={headingStyle}>
        WELCOME TO TOURTRAVEL
      </Heading>

      <Text style={leadTextStyle}>Your next backcountry expedition starts here.</Text>

      <Text style={paragraphStyle}>
        Hi <strong>{firstName}</strong>,
      </Text>

      <Text style={paragraphStyle}>
        Welcome to the TourTravel collective! Your traveler profile has been successfully
        registered. You now have full access to our curated wilderness itineraries, verified route
        waypoints, and lead-guide telemetry across the Himalayas, Western Ghats, and beyond.
      </Text>

      {/* Feature telemetry box */}
      <div style={featureBoxStyle}>
        <table cellPadding="0" cellSpacing="0" border={0} style={{ width: '100%' }}>
          <tbody>
            <tr>
              <td style={featureItemStyle}>
                <span style={featureTagStyle}>ROUTES</span>
                <span style={featureTitleStyle}>Verified GPS Trails</span>
              </td>
              <td style={featureItemStyle}>
                <span style={featureTagStyle}>SAFETY</span>
                <span style={featureTitleStyle}>Certified Lead Guides</span>
              </td>
              <td style={featureItemStyle}>
                <span style={featureTagStyle}>PAYMENT</span>
                <span style={featureTitleStyle}>Stripe Protected</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <Text style={paragraphStyle}>
        Visit your traveler profile to complete your account settings, review upcoming departures,
        or reserve your first expedition:
      </Text>

      <EmailButton href={url} variant="accent">
        ACCESS TRAVELER PORTAL ↗
      </EmailButton>

      <EmailDivider spacing="md" />

      <Text style={footnoteStyle}>
        Need guidance selecting the right trail grade or difficulty? Contact our dispatch desk
        anytime at{' '}
        <span style={{ color: '#121212', fontWeight: 'bold' }}>support@tourtravel.com</span>.
      </Text>

      <Text style={signatureStyle}>— The TourTravel Expedition Operations Team</Text>
    </EmailLayout>
  );
};

export default WelcomeEmail;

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

const featureBoxStyle: React.CSSProperties = {
  backgroundColor: '#FAFAF8',
  border: '1px solid #DEDED8',
  padding: '16px 12px',
  margin: '20px 0',
};

const featureItemStyle: React.CSSProperties = {
  padding: '0 8px',
  textAlign: 'left',
};

const featureTagStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  fontWeight: 'bold',
  letterSpacing: '1px',
  color: '#63F76B',
  backgroundColor: '#121212',
  padding: '2px 5px',
  width: 'fit-content',
  marginBottom: '4px',
};

const featureTitleStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '11px',
  fontWeight: 'bold',
  color: '#121212',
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
