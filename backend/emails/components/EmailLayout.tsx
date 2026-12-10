import * as React from 'react';
import { Html, Head, Preview, Body, Container, Section } from '@react-email/components';
import { EmailHeader } from './EmailHeader';
import { EmailFooter } from './EmailFooter';

interface EmailLayoutProps {
  previewText: string;
  children: React.ReactNode;
  frontendUrl?: string;
}

export const EmailLayout: React.FC<EmailLayoutProps> = ({
  previewText,
  children,
  frontendUrl = 'http://localhost:5173',
}) => {
  return (
    <Html lang="en">
      <Head>
        <meta httpEquiv="Content-Type" content="text/html; charset=UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </Head>
      <Preview>{previewText}</Preview>
      <Body style={mainBodyStyle}>
        <Container style={containerStyle}>
          {/* Top Neon Green Accent Bar */}
          <div style={topAccentBarStyle} />

          {/* Email Outer Shell */}
          <div style={cardShellStyle}>
            {/* Standard TourTravel Header */}
            <EmailHeader />

            {/* Email Body Content */}
            <Section style={contentSectionStyle}>{children}</Section>

            {/* Standard TourTravel Dark Footer */}
            <EmailFooter frontendUrl={frontendUrl} />
          </div>
        </Container>
      </Body>
    </Html>
  );
};

const mainBodyStyle: React.CSSProperties = {
  backgroundColor: '#FAFAF8',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  margin: '0',
  padding: '32px 12px',
  WebkitFontSmoothing: 'antialiased',
};

const containerStyle: React.CSSProperties = {
  maxWidth: '600px',
  margin: '0 auto',
};

const topAccentBarStyle: React.CSSProperties = {
  height: '3px',
  backgroundColor: '#63F76B',
  width: '100%',
};

const cardShellStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #DEDED8',
  borderTop: 'none',
  boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
};

const contentSectionStyle: React.CSSProperties = {
  padding: '36px 32px',
  backgroundColor: '#FFFFFF',
};
