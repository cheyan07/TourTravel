import * as React from 'react';
import { Hr } from '@react-email/components';

interface EmailDividerProps {
  spacing?: 'sm' | 'md' | 'lg';
}

export const EmailDivider: React.FC<EmailDividerProps> = ({ spacing = 'md' }) => {
  const marginMap = {
    sm: '16px 0',
    md: '24px 0',
    lg: '32px 0',
  };

  const dividerStyle: React.CSSProperties = {
    borderColor: '#DEDED8',
    borderStyle: 'solid',
    borderWidth: '1px 0 0 0',
    margin: marginMap[spacing],
  };

  return <Hr style={dividerStyle} />;
};
