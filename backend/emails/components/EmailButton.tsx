import * as React from 'react';
import { Button } from '@react-email/components';

interface EmailButtonProps {
  href: string;
  children: React.ReactNode;
  variant?: 'primary' | 'accent';
  align?: 'left' | 'center' | 'right';
}

export const EmailButton: React.FC<EmailButtonProps> = ({
  href,
  children,
  variant = 'primary',
  align = 'left',
}) => {
  const isAccent = variant === 'accent';

  const buttonStyle: React.CSSProperties = {
    display: 'inline-block',
    backgroundColor: isAccent ? '#63F76B' : '#121212',
    color: isAccent ? '#121212' : '#FFFFFF',
    fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
    fontSize: '12px',
    fontWeight: 'bold',
    letterSpacing: '1.5px',
    textTransform: 'uppercase',
    textDecoration: 'none',
    padding: '14px 28px',
    borderRadius: '0px',
    border: isAccent ? '1px solid #4EE056' : '1px solid #121212',
    textAlign: 'center',
  };

  const containerStyle: React.CSSProperties = {
    textAlign: align,
    margin: '24px 0',
  };

  return (
    <div style={containerStyle}>
      <Button href={href} style={buttonStyle}>
        {children}
      </Button>
    </div>
  );
};
