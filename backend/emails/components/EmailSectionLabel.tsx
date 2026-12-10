import * as React from 'react';
import { Text } from '@react-email/components';

interface EmailSectionLabelProps {
  children: React.ReactNode;
  accent?: boolean;
}

export const EmailSectionLabel: React.FC<EmailSectionLabelProps> = ({
  children,
  accent = false,
}) => {
  const labelStyle: React.CSSProperties = {
    fontFamily: "'SF Mono', Consolas, Monaco, 'Courier New', monospace",
    fontSize: '10px',
    fontWeight: 'bold',
    letterSpacing: '2px',
    textTransform: 'uppercase',
    color: accent ? '#121212' : '#6B6B67',
    backgroundColor: accent ? '#63F76B' : '#FAFAF8',
    border: accent ? '1px solid #4EE056' : '1px solid #DEDED8',
    display: 'inline-block',
    padding: '3px 8px',
    margin: '0 0 14px 0',
  };

  return <Text style={labelStyle}>{children}</Text>;
};
