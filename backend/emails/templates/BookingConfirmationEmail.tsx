import * as React from 'react';
import { Heading, Text } from '@react-email/components';
import { EmailLayout } from '../components/EmailLayout';
import { EmailSectionLabel } from '../components/EmailSectionLabel';
import { EmailButton } from '../components/EmailButton';
import { EmailDivider } from '../components/EmailDivider';

export interface BookingConfirmationEmailProps {
  firstName: string;
  tourName: string;
  bookingRef: string;
  departureDate?: string;
  duration?: number | string;
  amount: string;
  currency?: string;
  bookingUrl: string;
  frontendUrl?: string;
  spocName?: string;
  numberOfTravelers?: number;
  pricePerPerson?: string | number;
  travelers?: Array<{ name: string; age?: number }>;
}

export const BookingConfirmationEmail: React.FC<BookingConfirmationEmailProps> = ({
  firstName = 'Traveler',
  tourName = 'The Himalayan Mountain Escape',
  bookingRef = 'TT-372620',
  departureDate = 'Nov 2026',
  duration = 7,
  amount = '19,999',
  currency = 'INR',
  bookingUrl = 'http://localhost:5173/my-tours',
  frontendUrl = 'http://localhost:5173',
  spocName,
  numberOfTravelers = 1,
  pricePerPerson,
  travelers = [],
}) => {
  const primaryName = spocName || firstName || 'Traveler';

  return (
    <EmailLayout
      previewText={`Confirmed: Your expedition departure for ${tourName} [#${bookingRef}] is secured.`}
      frontendUrl={frontendUrl}
    >
      <EmailSectionLabel accent>VERIFIED EXPEDITION RESERVATION</EmailSectionLabel>

      <Heading as="h1" style={headingStyle}>
        EXPEDITION RESERVED
      </Heading>

      <Text style={leadTextStyle}>Stripe payment verified · Group departure confirmed</Text>

      <Text style={paragraphStyle}>
        Hi <strong>{primaryName}</strong>,
      </Text>

      <Text style={paragraphStyle}>
        Your group reservation for <strong>{tourName}</strong> has been confirmed! Payment has been
        verified through Stripe and your place in the traveler manifest is secured. As the Single
        Point of Contact (SPOC), you will receive all trip communications and guide telemetry.
      </Text>

      {/* Telemetry Data Matrix */}
      <div style={telemetryContainerStyle}>
        <div style={matrixHeaderStyle}>
          <span style={matrixTitleStyle}>MANIFEST TELEMETRY DATA</span>
          <span style={confirmedBadgeStyle}>● PAID / CONFIRMED</span>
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
                <span style={cellLabelStyle}>SPOC / CONTACT</span>
                <span style={cellValueStyle}>{primaryName}</span>
              </td>
              <td style={dataCellRightStyle}>
                <span style={cellLabelStyle}>GROUP SIZE</span>
                <span style={cellValueStyle}>
                  {numberOfTravelers} {numberOfTravelers === 1 ? 'TRAVELER' : 'TRAVELERS'}
                </span>
              </td>
            </tr>
            <tr>
              <td style={dataCellLeftStyle}>
                <span style={cellLabelStyle}>DEPARTURE WINDOW</span>
                <span style={cellValueStyle}>{departureDate}</span>
              </td>
              <td style={dataCellRightStyle}>
                <span style={cellLabelStyle}>DURATION</span>
                <span style={cellValueStyle}>{duration} DAYS</span>
              </td>
            </tr>
            <tr>
              <td style={dataCellLeftBottomStyle}>
                <span style={cellLabelStyle}>
                  {pricePerPerson
                    ? `PRICE (${numberOfTravelers} × ₹${pricePerPerson})`
                    : 'TOTAL PAID'}
                </span>
                <span style={amountValueStyle}>
                  ₹{amount} {currency}
                </span>
              </td>
              <td style={dataCellRightBottomStyle}>
                <span style={cellLabelStyle}>PAYMENT METHOD</span>
                <span style={cellValueStyle}>Stripe Hosted Checkout</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Traveler Roster Section */}
      {travelers && travelers.length > 0 && (
        <div style={rosterContainerStyle}>
          <div style={rosterHeaderStyle}>
            <span style={rosterTitleStyle}>REGISTERED TRAVELER ROSTER</span>
            <span style={rosterCountBadgeStyle}>{travelers.length} REGISTERED</span>
          </div>
          <table
            cellPadding="0"
            cellSpacing="0"
            border={0}
            style={{ width: '100%', borderCollapse: 'collapse' }}
          >
            <thead>
              <tr style={rosterTableHeadStyle}>
                <th style={rosterThNumStyle}>NO.</th>
                <th style={rosterThNameStyle}>TRAVELER NAME</th>
                <th style={rosterThAgeStyle}>AGE</th>
              </tr>
            </thead>
            <tbody>
              {travelers.map((traveler, index) => (
                <tr key={index} style={index % 2 === 0 ? rosterRowEvenStyle : rosterRowOddStyle}>
                  <td style={rosterTdNumStyle}>#{String(index + 1).padStart(2, '0')}</td>
                  <td style={rosterTdNameStyle}>{traveler.name}</td>
                  <td style={rosterTdAgeStyle}>{traveler.age ? `${traveler.age} yrs` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Text style={paragraphStyle}>
        Review your complete trail itinerary, lead-guide contact information, and waypoint route
        maps directly in your reserved departures dashboard:
      </Text>

      <EmailButton href={bookingUrl} variant="accent">
        VIEW RESERVED EXPEDITION ↗
      </EmailButton>

      <EmailDivider spacing="md" />

      <Text style={footnoteStyle}>
        Preparation guidelines and equipment pack lists will be synchronized to your profile 14 days
        prior to departure base assembly.
      </Text>

      <Text style={signatureStyle}>— The TourTravel Backcountry Dispatch Team</Text>
    </EmailLayout>
  );
};

export default BookingConfirmationEmail;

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

const amountValueStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '16px',
  color: '#121212',
  fontWeight: 800,
};

// Traveler Roster Styles
const rosterContainerStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #DEDED8',
  margin: '20px 0 24px 0',
};

const rosterHeaderStyle: React.CSSProperties = {
  backgroundColor: '#F3F4F0',
  padding: '8px 14px',
  borderBottom: '1px solid #DEDED8',
};

const rosterTitleStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '10px',
  color: '#121212',
  letterSpacing: '1px',
  textTransform: 'uppercase',
  fontWeight: 'bold',
};

const rosterCountBadgeStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  color: '#6B6B67',
  float: 'right',
  letterSpacing: '1px',
  textTransform: 'uppercase',
};

const rosterTableHeadStyle: React.CSSProperties = {
  backgroundColor: '#FAFAF8',
  borderBottom: '1px solid #E5E7EB',
};

const rosterThNumStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  color: '#8E8E8A',
  letterSpacing: '1px',
  textTransform: 'uppercase',
  padding: '6px 12px',
  textAlign: 'left',
  width: '15%',
};

const rosterThNameStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  color: '#8E8E8A',
  letterSpacing: '1px',
  textTransform: 'uppercase',
  padding: '6px 12px',
  textAlign: 'left',
  width: '60%',
};

const rosterThAgeStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  color: '#8E8E8A',
  letterSpacing: '1px',
  textTransform: 'uppercase',
  padding: '6px 12px',
  textAlign: 'right',
  width: '25%',
};

const rosterRowEvenStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  borderBottom: '1px solid #F0F0EE',
};

const rosterRowOddStyle: React.CSSProperties = {
  backgroundColor: '#FAFAF8',
  borderBottom: '1px solid #F0F0EE',
};

const rosterTdNumStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#8E8E8A',
  padding: '8px 12px',
};

const rosterTdNameStyle: React.CSSProperties = {
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '12px',
  fontWeight: 600,
  color: '#121212',
  padding: '8px 12px',
};

const rosterTdAgeStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '11px',
  color: '#6B6B67',
  padding: '8px 12px',
  textAlign: 'right',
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
