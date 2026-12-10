import * as React from 'react';
import { Section, Text, Link } from '@react-email/components';

interface EmailFooterProps {
  frontendUrl?: string;
}

export const EmailFooter: React.FC<EmailFooterProps> = ({
  frontendUrl = 'http://localhost:5173',
}) => {
  return (
    <Section style={footerSectionStyle}>
      {/* Brand & telemetry line */}
      <table
        cellPadding="0"
        cellSpacing="0"
        border={0}
        style={{ width: '100%', marginBottom: '16px' }}
      >
        <tbody>
          <tr>
            <td align="left" style={{ verticalAlign: 'middle' }}>
              <span style={footerBrandStyle}>TOURTRAVEL</span>
            </td>
            <td align="right" style={{ verticalAlign: 'middle' }}>
              <span style={telemetryStatusStyle}>
                <span style={pulseDotStyle}>●</span> OPERATIONAL SYSTEM
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Editorial brief */}
      <Text style={footerDescriptionStyle}>
        Precision-planned wilderness expeditions with certified mountain guides, live GPS mapping,
        and verified post-trip reviews.
      </Text>

      {/* Divider */}
      <div style={footerDividerStyle} />

      {/* Sub-footer links & copyright */}
      <table cellPadding="0" cellSpacing="0" border={0} style={{ width: '100%' }}>
        <tbody>
          <tr>
            <td align="left" style={{ verticalAlign: 'middle' }}>
              <Text style={copyrightStyle}>
                © {new Date().getFullYear()} TourTravel Inc. All rights reserved.
              </Text>
            </td>
            <td align="right" style={{ verticalAlign: 'middle' }}>
              <Link href={frontendUrl} style={portalLinkStyle}>
                VISIT EXPEDITION PORTAL ↗
              </Link>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
};

const footerSectionStyle: React.CSSProperties = {
  backgroundColor: '#121212',
  padding: '32px 32px',
  borderTop: '2px solid #262626',
};

const footerBrandStyle: React.CSSProperties = {
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '15px',
  fontWeight: 900,
  letterSpacing: '-0.3px',
  color: '#FFFFFF',
  textTransform: 'uppercase',
};

const telemetryStatusStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '10px',
  letterSpacing: '1px',
  color: '#63F76B',
  fontWeight: 'bold',
  textTransform: 'uppercase',
};

const pulseDotStyle: React.CSSProperties = {
  color: '#63F76B',
  marginRight: '4px',
};

const footerDescriptionStyle: React.CSSProperties = {
  margin: '0 0 16px 0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '11px',
  lineHeight: '18px',
  color: '#8E8E8A',
};

const footerDividerStyle: React.CSSProperties = {
  height: '1px',
  backgroundColor: '#262626',
  margin: '16px 0',
};

const copyrightStyle: React.CSSProperties = {
  margin: '0',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '10px',
  color: '#6B6B67',
  letterSpacing: '0.5px',
};

const portalLinkStyle: React.CSSProperties = {
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '10px',
  color: '#63F76B',
  textDecoration: 'none',
  fontWeight: 'bold',
  letterSpacing: '1px',
  textTransform: 'uppercase',
};
