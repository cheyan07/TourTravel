import * as React from 'react';
import { Section, Row, Column, Text } from '@react-email/components';

interface EmailHeaderProps {
  brandName?: string;
  tagline?: string;
}

export const EmailHeader: React.FC<EmailHeaderProps> = ({
  brandName = 'TOURTRAVEL',
  tagline = 'EXPLORE · DISCOVER',
}) => {
  return (
    <Section style={headerSectionStyle}>
      <Row>
        <Column align="left" style={headerColumnStyle}>
          <table cellPadding="0" cellSpacing="0" border={0} style={{ borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                {/* Small sharp green logo mark box */}
                <td style={logoBoxStyle}>
                  <span style={logoTextStyle}>TT</span>
                </td>
                <td style={{ paddingLeft: '12px', verticalAlign: 'middle' }}>
                  <Text style={brandTextStyle}>{brandName}</Text>
                  <Text style={taglineTextStyle}>{tagline}</Text>
                </td>
              </tr>
            </tbody>
          </table>
        </Column>
        <Column align="right" style={statusColumnStyle}>
          <span style={statusBadgeStyle}>
            <span style={statusDotStyle}>●</span> EXPEDITIONS
          </span>
        </Column>
      </Row>
    </Section>
  );
};

const headerSectionStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  padding: '24px 32px',
  borderBottom: '1px solid #DEDED8',
};

const headerColumnStyle: React.CSSProperties = {
  verticalAlign: 'middle',
};

const logoBoxStyle: React.CSSProperties = {
  width: '36px',
  height: '36px',
  backgroundColor: '#121212',
  border: '2px solid #63F76B',
  textAlign: 'center',
  verticalAlign: 'middle',
};

const logoTextStyle: React.CSSProperties = {
  color: '#63F76B',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '14px',
  fontWeight: 'bold',
  letterSpacing: '1px',
  lineHeight: '36px',
  display: 'block',
};

const brandTextStyle: React.CSSProperties = {
  margin: '0',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontSize: '18px',
  fontWeight: 900,
  letterSpacing: '-0.5px',
  color: '#121212',
  textTransform: 'uppercase',
  lineHeight: '1.1',
};

const taglineTextStyle: React.CSSProperties = {
  margin: '2px 0 0 0',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  letterSpacing: '2px',
  color: '#6B6B67',
  textTransform: 'uppercase',
  lineHeight: '1.2',
};

const statusColumnStyle: React.CSSProperties = {
  verticalAlign: 'middle',
};

const statusBadgeStyle: React.CSSProperties = {
  display: 'inline-block',
  fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
  fontSize: '9px',
  letterSpacing: '1.5px',
  color: '#121212',
  backgroundColor: '#FAFAF8',
  border: '1px solid #DEDED8',
  padding: '4px 8px',
  fontWeight: 'bold',
  textTransform: 'uppercase',
};

const statusDotStyle: React.CSSProperties = {
  color: '#63F76B',
  marginRight: '4px',
};
